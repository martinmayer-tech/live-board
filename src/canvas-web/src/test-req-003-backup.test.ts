import { addItem, itemsToJson, listItems } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { openBackup, saveBackup } from "./backup.ts";
import type { BoardEntry } from "./board-list.ts";
import { mount } from "./hook-runtime.ts";
import { takeCopy } from "./new-board.ts";
import { openZip, ZipWriter } from "./unpack.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const saved: { blob: Blob; name: string }[] = [];
vi.mock("./board-export.ts", async (original) => ({ ...(await original<object>()), dataAddress: async (blob: Blob) => `data:image/png;base64,${btoa(await blob.text())}`, saveFile: (blob: Blob, name: string) => void saved.push({ blob, name }) }));
const { BackupPanel } = await import("./BackupPanel.tsx");

const PICTURE = "p".repeat(43);
const board = (title: string, text: string, withPicture = false) => {
  const doc = new Y.Doc();
  addItem(doc, { kind: "note", x: 0, y: 0, w: 200, h: 120, text });
  if (withPicture) addItem(doc, { kind: "image", x: 0, y: 200, w: 200, h: 120, picture: PICTURE });
  return JSON.stringify({ title, ...(JSON.parse(itemsToJson(listItems(doc))) as object) });
};
const entries: BoardEntry[] = [{ id: "a", title: "Plan: A/B", at: 2 }, { id: "b", title: "Gone", at: 1 }, { id: "c", title: "", at: 0 }];
const token = () => Promise.resolve("person");
const tag = (name: string) => (_: unknown, type: unknown) => type === name;
const call = (props: Record<string, unknown> | undefined, handler: string, event: object = {}) => (props?.[handler] as (e: unknown) => unknown)(event);
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe("0000168 REQ-003: one file with every board", () => {
  const refuse = (error: string, status: number) => Response.json({ error }, { status });
  const answer = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  let busy = 0;
  beforeEach(() => {
    busy = 0;
    answer.mockReset().mockImplementation((url) => {
      if (busy-- > 0) return Promise.resolve(refuse("too-many-requests", 429));
      if (url.endsWith("/a/file")) return Promise.resolve(new Response(board("Plan: A/B", "Hello", true)));
      if (url.endsWith("/c/file")) return Promise.resolve(new Response(board("", "Third", false)));
      if (url.endsWith(PICTURE)) return Promise.resolve(new Response("png"));
      return Promise.resolve(refuse("not-a-member", 403));
    });
  });

  it("AC-1: packs the boards with their pictures, tells each step, and names what is missing", async () => {
    const steps: number[] = [];
    const { file, saved: count, missing } = await saveBackup(entries, "http://sync.test", token, { onStep: (done) => steps.push(done), fetchFn: answer });
    expect([steps, count, missing]).toEqual([[1, 2, 3], 2, ["Gone"]]);
    const zip = await openZip(file);
    expect(zip?.names).toEqual(["001 Plan A B.json", "003 Untitled board.json"]);
    expect(JSON.parse((await zip?.read("001 Plan A B.json")) as string)).toMatchObject({ title: "Plan: A/B", pictures: { [PICTURE]: "data:image/png;base64,cG5n" } });
    expect(answer.mock.calls.map(([url]) => url.slice(31))).toEqual(["a/file", `a/pictures/${PICTURE}`, "b/file", "c/file"]);
  });

  it("AC-1: waits for a busy server, and gives a board up after nine tries", async () => {
    busy = 2;
    const rest = vi.fn(() => Promise.resolve());
    expect(await saveBackup(entries.slice(0, 1), "http://sync.test", token, { rest, fetchFn: answer })).toMatchObject({ saved: 1, missing: [] });
    expect(rest.mock.calls).toEqual([[10_000], [10_000]]);
    busy = 100;
    expect(await saveBackup(entries.slice(0, 1), "http://sync.test", token, { rest, fetchFn: answer })).toMatchObject({ saved: 0, missing: ["Plan: A/B"] });
    expect(rest).toHaveBeenCalledTimes(10);
  });

  it("AC-1: stops when the person says so", async () => {
    const control = new AbortController();
    const running = saveBackup(entries, "http://sync.test", token, { signal: control.signal, onStep: () => control.abort(), fetchFn: answer });
    await expect(running).rejects.toThrow();
    expect(answer.mock.calls.some(([url]) => url.endsWith("/b/file"))).toBe(false);
  });

  it("AC-2: brings each board back with its name", async () => {
    const { file } = await saveBackup(entries, "http://sync.test", token, { fetchFn: answer });
    const kept = await openBackup(new File([file], "backup.zip"));
    expect(kept?.map(({ name }) => name)).toEqual(["Plan A B", "Untitled board"]);
    expect(await kept?.[0]?.read()).toMatchObject({ title: "Plan: A/B" });
    expect(await kept?.[1]?.read()).toMatchObject({ title: "Untitled board" });
  });

  it("AC-2: opens the file of one board, and refuses what is no board", async () => {
    const [one] = (await openBackup(new File([board("", "x")], "My plan.json"))) ?? [];
    expect([one?.name, (await one?.read())?.title]).toEqual(["My plan", "My plan"]);
    for (const wrong of ["words", "{}", ""]) expect(await openBackup(new File([wrong], "a.json"))).toBeUndefined();
    const zip = new ZipWriter();
    await zip.add("a.txt", "x");
    expect(await openBackup(new File([zip.finish()], "b.zip"))).toBeUndefined();
    await zip.add("folder/004 Bad.json", "{}");
    const [bad] = (await openBackup(new File([zip.finish()], "b.zip"))) ?? [];
    expect([bad?.name, await bad?.read()]).toEqual(["Bad", undefined]);
  });
});

describe("0000168 REQ-003: the part of the home page", () => {
  const address = { hash: "" };
  beforeEach(() => {
    saved.length = 0;
    address.hash = "";
    vi.stubGlobal("location", address);
  });
  const show = (save: Parameters<typeof BackupPanel>[0]["save"]) => {
    const view = mount(createElement(BackupPanel, { boards: entries, save }));
    const at = (id: string) => ["button", "input", "p", "span"].flatMap((kind) => view.all(tag(kind))).find((props) => props["data-testid"] === id);
    return { view, at };
  };

  it("AC-1: saves the file with its date, and says what it holds", async () => {
    const { at, view } = show((_, options) => {
      options.onStep?.(2);
      return settle().then(() => ({ file: new Blob(["zip"]), saved: 1, missing: ["Gone"] }));
    });
    call(at("backup-save"), "onClick");
    expect(view.all(tag("progress"))[0]).toMatchObject({ max: 3, value: 2 });
    await settle(5);
    expect(saved[0]?.name).toMatch(/^live-board-backup-\d{4}-\d{2}-\d{2}\.zip$/);
    expect(at("backup-notice")?.["children"]).toBe("The file holds 1 board. These didn't load: Gone.");
  });

  it("AC-1: says when it fails, and says nothing when the person stops it", async () => {
    const failed = show(() => Promise.reject(new Error("offline")));
    call(failed.at("backup-save"), "onClick");
    await settle(5);
    expect(failed.at("backup-notice")?.["children"]).toBe("The backup didn't work. Try again soon.");
    const stopped = show((_, { signal }) => new Promise((__, reject) => signal?.addEventListener("abort", () => reject(new Error("stop")))));
    call(stopped.at("backup-save"), "onClick");
    call(stopped.view.all(tag("button")).find((props) => props["children"] === "Stop"), "onClick");
    await settle(5);
    expect([stopped.at("backup-notice"), stopped.view.all(tag("progress")).length, saved.length]).toEqual([undefined, 0, 0]);
  });

  it("AC-2: lists the boards of a file, and opens one as a new board", async () => {
    const { at } = show(undefined);
    expect(at("backup-save")).toBeUndefined();
    const choose = async (file: File) => {
      call(at("backup-file"), "onChange", { target: { files: [file], value: "x" } });
      await settle(10);
    };
    await choose(new File(["no"], "a.json"));
    expect(at("backup-notice")?.["children"]).toBe("This file holds no boards.");
    await choose(new File([board("Plan", "x")], "a.json"));
    call(at("backup-board"), "onClick");
    await settle(5);
    expect(takeCopy(`board:${address.hash.slice(1)}`)).toMatchObject({ title: "Plan" });
  });
});
