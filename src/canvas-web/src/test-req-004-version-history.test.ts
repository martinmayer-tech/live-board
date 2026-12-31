import { addItem, authorMark, createNote, deleteItems, listItems, readSession, setPrivate } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { BoardPictures } from "./board-pictures.ts";
import { HIDDEN_TEXT } from "./board-session.ts";
import { BoardVersions, byDay, type Version } from "./board-versions.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { VersionHistory } = await import("./VersionHistory.tsx");

const me = { id: "ada", name: "Ada" };
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
type Answer = { status?: number; body?: unknown; wait?: Promise<unknown> };

let h: Harness;
/** The versions that the server holds, the newest first, and what it was asked. */
let list: (Version & { state: Y.Doc })[];
let asked: string[];
let answers: Record<string, Answer>;
let versions: BoardVersions;

const doc = (...texts: string[]) => {
  const made = new Y.Doc();
  for (const text of texts) createNote(made, { x: 0, y: 0, text });
  return made;
};
const version = (id: string, name = "", createdAt = "2026-12-30T10:00:00Z") => ({ id, name, author: name && "Bo", createdAt, canDelete: name !== "", state: doc(`in ${id}`) });

const serve = async (url: string, init?: RequestInit): Promise<Response> => {
  const method = init?.method ?? "GET";
  const path = url.replace("http://api/api/v1/boards/plan/versions", "");
  const line = `${method} ${path}${typeof init?.body === "string" ? ` ${init.body}` : ""}`;
  asked.push(line);
  const known = answers[line] ?? answers[method];
  await known?.wait;
  if (known?.status) return new Response(JSON.stringify(known.body ?? {}), { status: known.status });
  const id = path.slice(1);
  if (method === "GET" && id) return new Response(new Uint8Array(Y.encodeStateAsUpdate(list.find((each) => each.id === id)?.state as Y.Doc)));
  if (method === "DELETE") list = list.filter((each) => each.id !== id);
  return new Response(JSON.stringify({ versions: list.map(({ id: own, name, author, createdAt, canDelete }) => ({ id: own, name, author, createdAt, canDelete })) }));
};

beforeEach(() => {
  h = createHarness();
  list = [version("b"), version("a", "Plan A")];
  asked = [];
  answers = {};
  versions = new BoardVersions("http://api", "board:plan", me, undefined, serve);
});
const texts = () => versions.items.map((item) => ("text" in item ? item.text : ""));

describe("req-004-version-history: the versions of a board", () => {
  it("AC-1: loads the list, and shows the newest version, then another", async () => {
    await versions.load();
    expect(versions.state.get()).toMatchObject({ chosen: "b", ready: true, busy: false, notice: "" });
    expect(texts()).toEqual(["in b"]);
    await versions.open("a");
    expect(texts()).toEqual(["in a"]);
    expect(asked).toEqual(["GET ", "GET /b", "GET /a"]);
  });

  it("AC-1: a slow answer never replaces a later choice", async () => {
    let release = () => {};
    answers["GET /b"] = { wait: new Promise<void>((resolve) => (release = resolve)) };
    const slow = versions.open("b");
    await versions.open("a");
    release();
    await slow;
    expect([versions.state.get().chosen, texts()]).toEqual(["a", ["in a"]]);
  });

  it("AC-1: covers what others wrote in private when the version was made", async () => {
    const state = new Y.Doc();
    setPrivate(state, true);
    const { round } = readSession(state);
    addItem(state, { kind: "note", x: 0, y: 0, text: "mine", by: authorMark(round, "ada") });
    addItem(state, { kind: "note", x: 0, y: 0, text: "secret", by: authorMark(round, "bo") });
    list = [{ ...version("p"), state }];
    const masks = vi.fn();
    versions.onMask = masks;
    await versions.load();
    expect(texts().sort()).toEqual([HIDDEN_TEXT, "mine"].sort());
    expect(masks).toHaveBeenCalledTimes(1);
  });

  it("AC-2: brings a version back, after the server kept the board as it is", async () => {
    createNote(h.doc, { x: 0, y: 0, text: "now" });
    expect(await versions.bringBack(h.editor)).toBe(false);
    await versions.load();
    expect(await versions.bringBack(h.editor)).toBe(true);
    expect(asked.at(-1)).toBe("POST  {}");
    expect(listItems(h.doc)).toMatchObject([{ text: "in b" }]);
    h.editor.undo();
    expect(listItems(h.doc)).toMatchObject([{ text: "now" }]);
  });

  it("AC-2: changes nothing when the server can't keep the board first", async () => {
    const id = createNote(h.doc, { x: 0, y: 0, text: "now" });
    await versions.load();
    answers["POST"] = { status: 503, body: { error: "auth-unavailable" } };
    expect(await versions.bringBack(h.editor)).toBe(false);
    expect(listItems(h.doc)).toMatchObject([{ id, text: "now" }]);
    expect(versions.state.get().notice).toContain("didn't answer");
  });

  it("AC-3: keeps, names, and deletes a version, and says why it can't", async () => {
    await versions.load();
    expect(await versions.keep("Now")).toBe(true);
    expect(await versions.rename("b", "Good")).toBe(true);
    await versions.open("a");
    await versions.remove("a");
    expect(asked.slice(2)).toEqual(['POST  {"name":"Now"}', "GET ", 'POST /b {"name":"Good"}', "GET ", "GET /a", "DELETE /a", "GET ", "GET /b"]);
    expect(versions.state.get()).toMatchObject({ chosen: "b", ready: true });
    answers["POST"] = { status: 409, body: { error: "too-many-versions" } };
    expect(await versions.keep("More")).toBe(false);
    expect(versions.state.get().notice).toContain("no room");
    answers["DELETE"] = { status: 500 };
    await versions.remove("b");
    expect(versions.state.get()).toMatchObject({ chosen: "b", notice: expect.stringContaining("didn't answer") as string });
  });

  it("sends the token of a signed-in person", async () => {
    const seen: unknown[] = [];
    const signedIn = new BoardVersions("http://api", "board:plan", me, () => Promise.resolve("jwt"), (url, init) => {
      seen.push((init?.headers as Record<string, string>)["Authorization"]);
      return serve(url, init);
    });
    await signedIn.load();
    expect(seen).toEqual(["Bearer jwt", "Bearer jwt"]);
    signedIn.destroy();
  });

  it("puts the versions of each day under a heading", () => {
    const now = new Date(2026, 11, 31, 15);
    const at = (day: number, hour: number) => ({ ...version(`${day}-${hour}`), createdAt: new Date(2026, 11, day, hour).toISOString() });
    const days = byDay([at(31, 14), at(31, 9), at(29, 9)], now);
    expect(days.map(([, each]) => each.map(({ id }) => id))).toEqual([["31-14", "31-9"], ["29-9"]]);
    expect(days[0]?.[0]).toBe("Today");
    expect(days[1]?.[0]).toContain("29");
  });
});

describe("req-004-version-history: the window", () => {
  const pictures = { addressOf: () => undefined, load: () => Promise.resolve() } as unknown as BoardPictures;
  const start = async (readOnly = false) => {
    const [onClose, onCopy] = [vi.fn(), vi.fn()];
    const view = mount(createElement(VersionHistory, { versions, editor: h.editor, pictures, readOnly, onClose, onCopy }));
    view.text();
    await settled();
    await settled();
    return { view, onClose, onCopy };
  };
  const submit = async (props: Record<string, unknown> | undefined) => {
    (props?.["onSubmit"] as (e: object) => void)({ preventDefault: () => {} });
    await settled();
    await settled();
  };
  const type = (view: ReturnType<typeof mount>, label: string, value: string) =>
    (view.all((props, kind) => kind === "input" && props["aria-label"] === label)[0]?.["onChange"] as (e: object) => void)({ target: { value } });
  const form = (view: ReturnType<typeof mount>, label: string) => view.all((props, kind) => kind === "form" && props["aria-label"] === label)[0];

  it("AC-1 and AC-2: lists the versions, and brings the chosen one back", async () => {
    const { view, onClose } = await start();
    expect(view.text()).toContain("Plan A");
    const rows = view.all((props) => props["data-testid"] === "version");
    expect(rows.map((row) => row["aria-current"])).toEqual([true, false]);
    (rows[1]?.["onClick"] as () => void)();
    await settled();
    view.click("version-back");
    await settled();
    expect(listItems(h.doc)).toMatchObject([{ text: "in a" }]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("AC-3: names the board as it is, and one of its versions", async () => {
    const { view } = await start();
    const label = "Name the board as it is now";
    await submit(form(view, label));
    type(view, label, "Before lunch");
    await submit(form(view, label));
    expect(asked).toContain('POST  {"name":"Before lunch"}');
    expect(view.all((props) => props["aria-label"] === label && "value" in props)[0]?.["value"]).toBe("");
    (view.saying("button", "Name it")?.["onClick"] as () => void)();
    type(view, "Name of this version", "Good");
    await submit(form(view, "Name of this version"));
    expect(asked).toContain('POST /b {"name":"Good"}');
    expect(form(view, "Name of this version")).toBeUndefined();
  });

  it("AC-3: offers to delete only what this person may delete", async () => {
    const { view } = await start();
    expect(view.saying("button", "Delete")).toBeUndefined();
    await versions.open("a");
    (view.saying("button", "Delete")?.["onClick"] as () => void)();
    await settled();
    expect(asked).toContain("DELETE /a");
  });

  it("AC-4: a viewer looks and copies, and changes nothing", async () => {
    const { view, onCopy, onClose } = await start(true);
    expect(view.all((_, kind) => kind === "form")).toHaveLength(0);
    expect(view.has("version-back")).toBe(false);
    expect(view.saying("button", "Name it")).toBeUndefined();
    view.click("version-copy");
    await settled();
    expect(onCopy).toHaveBeenCalledWith(expect.stringContaining("in b"));
    view.click("versions-close");
    expect(onClose).toHaveBeenCalled();
  });

  it("AC-1: says what an empty list and a failure mean", async () => {
    list = [];
    const { view } = await start();
    expect(view.text()).toContain("No older version yet");
    expect(view.has("version-back")).toBe(false);
    answers["GET "] = { status: 503 };
    await versions.load();
    expect(view.all((props) => props["role"] === "alert")).toHaveLength(1);
  });

  it("deleting an object after a restore leaves the version alone", async () => {
    await versions.load();
    await versions.bringBack(h.editor);
    deleteItems(h.doc, listItems(h.doc).map(({ id }) => id));
    expect(texts()).toEqual(["in b"]);
  });
});
