import { addItem, deleteItems, listItems, listThreads } from "board-model";
import { beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { BoardComments, pinned, whenText } from "./board-comments.ts";
import { createHarness } from "./editor-harness.ts";

let doc: Y.Doc;
let ada: BoardComments;
beforeEach(() => {
  doc = new Y.Doc();
  ada = new BoardComments(doc, { id: "u1", name: "Ada" });
});
const texts = () => ada.state.get().threads.map(({ messages }) => messages.map(({ text }) => text));

describe("req-001-comments: threads on a board (ADR-0119)", () => {
  it("starts a thread where a person pressed, and answers in it", () => {
    expect(ada.send("nowhere", 1)).toBe(false);
    ada.begin({ x: 10, y: 20 }, undefined);
    expect([ada.send(" ", 1), ada.state.get().draft]).toEqual([false, { x: 10, y: 20, on: "" }]);
    expect(ada.send("Why?", 1)).toBe(true);
    const { open, draft, threads } = ada.state.get();
    expect([open, draft]).toEqual([threads[0]!.id, null]);
    void ada.send("Hello?", 2);
    expect(texts()).toEqual([["Why?", "Hello?"]]);
    ada.close();
    expect(ada.state.get().open).toBe("");
  });

  it("pins a thread to its object", () => {
    const h = createHarness();
    const comments = new BoardComments(h.doc, { id: "u1", name: "Ada" });
    h.editor.onComment = comments.begin;
    const id = addItem(h.doc, { kind: "note", x: 100, y: 100 });
    h.key("c");
    h.drag([[120, 130]]);
    expect(comments.state.get().draft).toEqual({ x: 20, y: 30, on: id });
    expect(h.editor.state.get().tool.name).toBe("select");
    void comments.send("Here", 1);
    h.editor.select([id]);
    h.key("ArrowRight", { shiftKey: true });
    expect(pinned(comments.state.get().threads, h.items(), false, "")[0]!.at).toEqual({ x: 130, y: 130 });
    h.editor.deleteSelected();
    expect(pinned(comments.state.get().threads, h.items(), false, "")[0]!.at).toEqual({ x: 130, y: 130 });
  });

  it("hides resolved threads, apart from the open one", () => {
    ada.begin({ x: 0, y: 0 }, undefined);
    void ada.send("Why?", 1);
    const { open: id } = ada.state.get();
    const shown = (all: boolean, open = "") => pinned(ada.state.get().threads, [], all, open).length;
    ada.resolve(id, true);
    expect([ada.state.get().open, shown(false), shown(true), shown(false, id)]).toEqual(["", 0, 1, 1]);
    ada.open(id);
    ada.resolve(id, false);
    expect([ada.state.get().open, shown(false)]).toEqual([id, 1]);
  });

  it("closes a thread that someone removes", () => {
    ada.begin({ x: 0, y: 0 }, undefined);
    void ada.send("one", 1);
    void ada.send("two", 2);
    const { open: id, threads } = ada.state.get();
    ada.removeMessage(id, threads[0]!.messages[0]!.id);
    expect([texts(), ada.state.get().open]).toEqual([[["two"]], id]);
    new BoardComments(doc, { id: "u2", name: "Alan" }).remove(id);
    expect([texts(), ada.state.get().open]).toEqual([[], ""]);
    ada.destroy();
    ada.begin({ x: 0, y: 0 }, undefined);
    void ada.send("after", 3);
    expect([texts(), listThreads(doc).length]).toEqual([[], 1]);
  });

  it("keeps the list and its filter", () => {
    ada.showList(true);
    ada.showAll(true);
    expect(ada.state.get()).toMatchObject({ listOpen: true, all: true });
  });

  it("puts a place in the middle of the view", () => {
    const h = createHarness();
    h.editor.lookAt({ x: 1000, y: 500 });
    expect(h.camera()).toEqual({ x: 600, y: 200, zoom: 1 });
    deleteItems(h.doc, []);
    expect(listItems(h.doc)).toEqual([]);
  });

  it("says how long ago", () => {
    const minutes = (n: number) => whenText(0, n * 60_000);
    expect([minutes(0.5), minutes(1), minutes(59), minutes(60), minutes(1439)]).toEqual(["now", "1 min ago", "59 min ago", "1 h ago", "23 h ago"]);
    expect(whenText(Date.UTC(2020, 5, 15, 12), Date.UTC(2026, 0, 1))).toContain("2020");
  });
});
