import { createNote, listNotes, setNoteText } from "board-model";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { applyAgentEdit, createBoardCopies, type AgentEditGuards, type BoardCopies } from "../src/agent-edit.ts";
import type { BoardStore } from "../src/storage.ts";
import { startAgentHarness, waitFor, type AgentHarness } from "./agent-harness.ts";

function setup(allowsSize: AgentEditGuards["allowsSize"] = () => true) {
  const live = new Y.Doc();
  const copies = createBoardCopies();
  const costs: number[] = [];
  const edit = <T>(change: (doc: Y.Doc) => T, over: Partial<AgentEditGuards> = {}) =>
    applyAgentEdit(copies, change, {
      isResetting: () => false,
      allowsSize,
      onCost: (bytes) => costs.push(bytes),
      transact: (apply) => {
        live.transact(() => apply(live));
        return Promise.resolve();
      },
      ...over,
    });
  return { live, copies, costs, edit };
}

const sameAs = (copies: BoardCopies, live: Y.Doc) => expect(Y.encodeStateAsUpdate(copies.of(live))).toEqual(Y.encodeStateAsUpdate(live));
const add = (text: string) => (doc: Y.Doc) => createNote(doc, { x: 0, y: 0, text });

describe("req-001-working-copy: an agent edit costs its own size", () => {
  afterEach(() => vi.useRealTimers());

  it("AC-1: only the first edit pays for the board", async () => {
    const { live, costs, edit } = setup();
    createNote(live, { x: 0, y: 0, text: "x".repeat(2000) });
    await edit(add("one"));
    await edit(add("two"));
    expect(costs).toHaveLength(3);
    expect(costs[0]).toBeGreaterThan(2000);
    expect(costs[1]).toBeLessThan(500);
    expect(costs[2]).toBeLessThan(500);
    expect(listNotes(live)).toHaveLength(3);
  });

  it("AC-1: the copy follows the edits of people", async () => {
    const { live, copies, edit } = setup();
    const id = await edit(add("one"));
    setNoteText(live, id, "changed by a person");
    expect(await edit((doc) => listNotes(doc).map((note) => note.text))).toEqual(["changed by a person"]);
    sameAs(copies, live);
  });

  it("AC-1: a change of several steps lands as one update", async () => {
    const { live, edit } = setup();
    const updates = vi.fn();
    live.on("update", updates);
    await edit((doc) => {
      add("one")(doc);
      add("two")(doc);
    });
    expect(updates).toHaveBeenCalledTimes(1);
    expect(listNotes(live)).toHaveLength(2);
  });

  it("AC-1: a change that does nothing sends no update and costs none", async () => {
    const { live, costs, edit } = setup();
    const updates = vi.fn();
    live.on("update", updates);
    expect(await edit(() => "same")).toBe("same");
    expect(costs).toHaveLength(1);
    expect(updates).not.toHaveBeenCalled();
  });

  it("AC-2: a refused edit leaves nothing behind for the next one", async () => {
    let allowed = false;
    const { live, copies, edit } = setup(() => allowed);
    await expect(edit(add("refused"))).rejects.toMatchObject({ code: "board-too-large" });
    expect(copies.size()).toBe(0);
    allowed = true;
    await edit(add("kept"));
    expect(listNotes(live).map((note) => note.text)).toEqual(["kept"]);
    sameAs(copies, live);
  });

  it("AC-2: a change that throws half way leaves nothing behind", async () => {
    const { live, copies, edit } = setup();
    await expect(
      edit((doc) => {
        add("half")(doc);
        throw new Error("no");
      }),
    ).rejects.toThrow("no");
    await edit(add("kept"));
    expect(listNotes(live).map((note) => note.text)).toEqual(["kept"]);
    sameAs(copies, live);
  });

  it("AC-2: a spent budget refuses the edit before the board is copied", async () => {
    const { copies, costs, edit } = setup();
    await expect(
      edit(add("late"), {
        beforeCopy: () => {
          throw new Error("spent");
        },
      }),
    ).rejects.toThrow("spent");
    expect(costs).toEqual([]);
    expect(copies.size()).toBe(0);
  });

  it("AC-3: the copy goes after a quiet time, and with its board", () => {
    vi.useFakeTimers();
    const copies = createBoardCopies(1000);
    const [quiet, closed] = [new Y.Doc(), new Y.Doc()];
    const copy = copies.of(quiet);
    copies.of(closed);
    closed.destroy();
    expect(copies.size()).toBe(1);
    vi.advanceTimersByTime(900);
    expect(copies.of(quiet)).toBe(copy);
    vi.advanceTimersByTime(900);
    expect(copies.size()).toBe(1);
    vi.advanceTimersByTime(100);
    expect(copies.size()).toBe(0);
  });
});

/** A board store that holds its states in a map. */
function mapStore() {
  const states = new Map<string, Uint8Array>();
  const store = vi.fn((name: string, state: Uint8Array) => {
    states.set(name, state);
    return Promise.resolve();
  });
  const board = { fetch: (name: string) => Promise.resolve(states.get(name) ?? null), store, close: () => Promise.resolve() };
  return { states, store, board: board as unknown as BoardStore };
}

describe("req-001-working-copy: the store after an agent edit", () => {
  let harness: AgentHarness | undefined;
  afterEach(() => harness?.close());

  it("AC-4: edits in a row share one store, and the board leaves memory after it", async () => {
    const { states, store, board } = mapStore();
    harness = await startAgentHarness({ store: board, storeDebounceMs: 300 });
    const { base, server } = harness;
    const { token } = await harness.issue(await harness.issuer.token("ada"), "write");
    const post = (text: string) =>
      fetch(`${base}/api/v1/boards/alpha/notes`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ x: 0, y: 0, text }),
      });
    for (const text of ["one", "two", "three"]) expect((await post(text)).status).toBe(201);
    expect(store).not.toHaveBeenCalled();
    expect(await waitFor(() => server.openBoards() === 0, 5000)).toBe(true);
    expect(store).toHaveBeenCalledTimes(1);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, states.get("board:alpha") ?? new Uint8Array());
    expect(listNotes(doc).map((note) => note.text).sort()).toEqual(["one", "three", "two"]);
  });

  it("AC-4: a server that stops stores an edit that still waits", async () => {
    const { states, board } = mapStore();
    harness = await startAgentHarness({ store: board });
    const { token } = await harness.issue(await harness.issuer.token("ada"), "write");
    await fetch(`${harness.base}/api/v1/boards/alpha/notes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ x: 0, y: 0, text: "last" }),
    });
    await harness.close();
    harness = undefined;
    expect(states.get("board:alpha")).toBeInstanceOf(Uint8Array);
  });
});
