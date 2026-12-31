import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addItem, createNote, deleteItems, listItems, listThreads, readTitle, restoreItems, setPrivate, readSession, setTitle, startThread, updateItems, ELEMENTS_ROOT, NOTES_ROOT } from "../src/index.ts";

/** A board, and a copy of how it is now. */
function board() {
  const doc = new Y.Doc();
  const note = createNote(doc, { x: 1, y: 2, text: "first" });
  const shape = addItem(doc, { kind: "shape", x: 0, y: 0, w: 100, h: 80, text: "box" });
  const version = () => {
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
    return copy;
  };
  return { doc, note, shape, version };
}

describe("req-003-restore: the objects of an older version", () => {
  it("AC-1: brings back what people deleted or changed, and takes away what they added", () => {
    const { doc, note, shape, version } = board();
    const old = version();
    const before = listItems(doc);
    deleteItems(doc, [note]);
    updateItems(doc, new Map([[shape, { x: 500, locked: true }]]));
    createNote(doc, { x: 9, y: 9, text: "later" });
    addItem(doc, { kind: "text", x: 0, y: 0, w: 100, h: 20, text: "later" });
    expect(restoreItems(doc, old)).toBe(4);
    expect(listItems(doc)).toEqual(before);
    expect(restoreItems(doc, old)).toBe(0);
  });

  it("AC-1: one undo takes it back", () => {
    const { doc, note, version } = board();
    const old = version();
    deleteItems(doc, [note]);
    createNote(doc, { x: 9, y: 9, text: "later" });
    const now = listItems(doc);
    const undo = new Y.UndoManager([doc.getMap(NOTES_ROOT), doc.getMap(ELEMENTS_ROOT)], { captureTimeout: 0 });
    restoreItems(doc, old);
    undo.undo();
    expect(listItems(doc)).toEqual(now);
    expect(undo.undoStack).toHaveLength(0);
  });

  it("AC-2: an object that is the same stays untouched, with the edits of others", () => {
    const { doc, shape, version } = board();
    const old = version();
    const other = version();
    createNote(doc, { x: 9, y: 9, text: "later" });
    const kept = doc.getMap(ELEMENTS_ROOT).get(shape);
    restoreItems(doc, old);
    expect(doc.getMap(ELEMENTS_ROOT).get(shape)).toBe(kept);
    updateItems(other, new Map([[shape, { text: "from another page" }]]));
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
    expect(listItems(doc).find((item) => item.id === shape)).toMatchObject({ text: "from another page" });
  });

  it("AC-1: the marks in a text count, also for the same words", () => {
    const { doc, note, version } = board();
    const text = () => (doc.getMap<Y.Map<unknown>>(NOTES_ROOT).get(note) as Y.Map<unknown>).get("text") as Y.Text;
    text().format(0, 3, { bold: true });
    const old = version();
    text().format(0, 3, { bold: null });
    expect(restoreItems(doc, old)).toBe(1);
    expect(text().toDelta()).toEqual([{ insert: "fir", attributes: { bold: true } }, { insert: "st" }]);
  });

  it("AC-2: the name, the comments, and the session stay", () => {
    const { doc, version } = board();
    const old = version();
    setTitle(doc, "Plan");
    startThread(doc, { on: "", x: 0, y: 0 }, { id: "ada", name: "Ada" }, "Why?", 1);
    setPrivate(doc, true);
    restoreItems(doc, old);
    expect([readTitle(doc), listThreads(doc).length, readSession(doc).round !== ""]).toEqual(["Plan", 1, true]);
  });

  it("AC-1: a broken object in a version stays out, and a broken one on the board goes", () => {
    const { doc, version } = board();
    const old = version();
    old.getMap(NOTES_ROOT).set("bad", new Y.Map([["x", "left"]]));
    doc.getMap(NOTES_ROOT).set("odd", "text");
    restoreItems(doc, old);
    expect([...doc.getMap(NOTES_ROOT).keys()]).toHaveLength(1);
  });
});
