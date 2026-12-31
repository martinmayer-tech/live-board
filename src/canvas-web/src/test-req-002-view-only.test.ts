import { addItem, castVote, listItems, startVote, type BoardItem } from "board-model";
import { describe, expect, it } from "vitest";
import { BoardSession } from "./board-session.ts";
import { createHarness } from "./editor-harness.ts";
import { clearViewOnlyMarks, createViewOnlyMark } from "./view-only.ts";

/** A board with two notes and a shape, whose person only looks at it. */
function start() {
  const h = createHarness();
  const place = { w: 100, h: 100 };
  const a = addItem(h.doc, { kind: "note", x: 0, y: 0, ...place, text: "one" });
  addItem(h.doc, { kind: "note", x: 200, y: 0, ...place, text: "two" });
  addItem(h.doc, { kind: "shape", x: 400, y: 0, ...place, text: "three" });
  h.editor.setReadOnly(true);
  return { ...h, a, before: JSON.stringify(listItems(h.doc)), now: () => JSON.stringify(listItems(h.doc)) };
}

describe("req-002-view-only: the editor of a viewer", () => {
  it("AC-1: no command changes the board", () => {
    const h = start();
    h.editor.select(h.items().map((item) => item.id));
    const { editor } = h;
    const commands: (() => void)[] = [
      () => editor.deleteSelected(), () => editor.style({ colour: "#ffffff" }), () => editor.lock(true), () => editor.order("front"),
      () => editor.group(), () => editor.ungroup(), () => editor.align("left"), () => editor.spread("x"), () => editor.tidy(),
      () => editor.nudge(5, 5), () => editor.duplicate(), () => editor.link("x"), () => editor.connect(), () => editor.undo(), () => editor.redo(),
      () => editor.add({ kind: "note", x: 0, y: 0 }), () => editor.insertPicture({ id: "p".repeat(43), w: 10, h: 10 }),
      () => editor.insertTemplate(h.items().map((item): BoardItem => ({ ...item }))), () => editor.doubleClick({ x: 700, y: 700 }), () => editor.doubleClick({ x: 50, y: 50 }),
      () => { editor.select([h.a]); editor.grow("right"); }, () => editor.openText(h.a),
      () => { editor.pasteFrom({ getData: (type: string) => (type === "text/plain" ? "words" : "") } as unknown as DataTransfer); },
    ];
    for (const command of commands) {
      command();
      expect(h.now()).toBe(h.before);
    }
    expect(h.textarea()).toBeNull();
    expect(editor.isWriting).toBe(false);
  });

  it("AC-1: no key or drag changes the board, and a drag on an object moves the view", () => {
    const h = start();
    for (const key of ["n", "p", "e", "s", "c", "Delete", "Enter", "ArrowRight", "]"]) {
      h.editor.select([h.a]);
      h.key(key);
      h.drag([[50, 50], [90, 70]]);
    }
    expect(h.now()).toBe(h.before);
    expect(h.editor.state.get().tool.name).toBe("select");
    const from = h.camera();
    h.drag([[50, 50], [90, 70]]);
    expect(h.camera()).not.toEqual(from);
  });

  it("AC-1: a viewer still picks an object, and moves around with the hand", () => {
    const h = start();
    h.drag([[50, 50]]);
    expect(h.selected()).toEqual([h.a]);
    h.editor.setTool({ name: "hand" });
    expect(h.editor.state.get().tool.name).toBe("hand");
  });

  it("AC-2: a new member can write at once, and a new viewer loses the open text field and the undo steps", () => {
    const h = start();
    h.editor.setReadOnly(false);
    h.editor.select([h.a]);
    h.editor.nudge(5, 0);
    expect(h.item(h.a).x).toBe(5);
    h.editor.openText(h.a);
    expect(h.editor.isWriting).toBe(true);
    h.editor.setReadOnly(true);
    expect(h.editor.isWriting).toBe(false);
    expect(h.editor.state.get()).toMatchObject({ readOnly: true, canUndo: false });
  });

  it("AC-1: a viewer sees the votes and gives none", () => {
    const h = start();
    const session = new BoardSession(h.doc, null, "viewer");
    session.setItems(h.items());
    startVote(h.doc, 3);
    castVote(h.doc, "someone", h.a, 1, () => true);
    session.setReadOnly(true);
    expect(session.vote(h.item(h.a))).toBe(false);
    expect([...session.state.get().totals]).toEqual([[h.a, 1]]);
    session.setReadOnly(false);
    expect(session.vote(h.item(h.a))).toBe(true);
    expect([...session.state.get().totals]).toEqual([[h.a, 2]]);
    session.destroy();
  });
});

describe("req-002-view-only: the page remembers that it only views", () => {
  it("AC-4: keeps one mark for each copy of a board", () => {
    const values = new Map<string, string>();
    const open = () => ({ getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), removeItem: (key: string) => void values.delete(key) });
    const [a, b] = [createViewOnlyMark(open, "a"), createViewOnlyMark(open, "b")];
    expect([a.get(), a.set(true), a.get(), b.get()]).toEqual([false, true, true, false]);
    expect([a.set(false), a.get()]).toEqual([true, false]);
  });

  it("AC-4: sign-out deletes the marks of that account alone", () => {
    const keys = ["live-board:view-only:offline:ada:board:a", "live-board:view-only:offline:ada:board:b", "live-board:view-only:offline:adam:board:a", "live-board:recent"];
    const open = () => ({ length: keys.length, key: (i: number) => keys[i] ?? null, removeItem: (key: string) => void keys.splice(keys.indexOf(key), 1) });
    clearViewOnlyMarks(open, "ada");
    expect(keys).toEqual(["live-board:view-only:offline:adam:board:a", "live-board:recent"]);
    expect(() => clearViewOnlyMarks(() => { throw new Error("storage is off"); }, "ada")).not.toThrow();
  });

  it("AC-4: says when the browser keeps nothing", () => {
    const mark = createViewOnlyMark(() => {
      throw new Error("storage is off");
    }, "a");
    expect([mark.get(), mark.set(true), mark.set(false)]).toEqual([false, false, false]);
  });
});
