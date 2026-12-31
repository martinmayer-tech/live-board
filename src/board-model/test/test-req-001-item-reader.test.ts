import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { ELEMENTS_ROOT, ItemReader, NOTES_ROOT, addItem, beginTextEdit, deleteItems, listItems, updateItems } from "../src/index.ts";

/** Random numbers that repeat, so a failure shows again. */
function dice(seed: number): (sides: number) => number {
  let state = seed;
  return (sides) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((state / 2_147_483_648) * sides);
  };
}

describe("req-001-item-reader: a large board reads only what changed", () => {
  it("AC-1: gives the list of listItems after every kind of change", () => {
    const [doc, peer] = [new Y.Doc(), new Y.Doc()];
    addItem(doc, { kind: "note", x: 0, y: 0 });
    const reader = new ItemReader(doc);
    const roll = dice(7);
    const ids = () => listItems(doc).map((item) => item.id);
    const any = () => ids()[roll(ids().length)] ?? "";
    for (let i = 0; i < 400; i++) {
      const what = roll(8);
      const at = { x: roll(900), y: roll(900) };
      if (what === 0) addItem(doc, { kind: "note", ...at });
      else if (what === 1) addItem(doc, { kind: roll(2) ? "frame" : "shape", ...at, w: 50, h: 50, ...(roll(3) ? {} : { z: roll(9) }) });
      else if (what === 2) addItem(doc, { kind: "connector", from: any(), to: any(), fromX: 0, fromY: 0, toX: 9, toY: 9 });
      else if (what === 3) deleteItems(doc, [any()]);
      else if (what === 4) updateItems(doc, new Map<string, Record<string, unknown>>([[any(), at], [any(), { locked: true }], [any(), { z: roll(20) }]]));
      else if (what === 5) {
        const note = listItems(doc).find((item) => item.kind === "note");
        if (note) beginTextEdit(doc, note.id).commit(`text ${i}`);
      } else if (what === 6) {
        Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
        updateItems(peer, new Map([[any(), at]]));
        Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer));
      }
      // Some reads take in several changes.
      if (roll(3)) expect(reader.read()).toEqual(listItems(doc));
    }
    expect(reader.read()).toEqual(listItems(doc));
  });

  it("AC-1: keeps each object that didn't change, and a line moves with its ends", () => {
    const doc = new Y.Doc();
    const box = (id: string, x: number) => addItem(doc, { id, kind: "shape", shape: "rect", x, y: 0, w: 50, h: 50 });
    box("a", 0);
    box("b", 200);
    box("c", 400);
    const line = (id: string, from: string, to: string) => addItem(doc, { id, kind: "connector", from, to, fromX: 0, fromY: 0, toX: 0, toY: 0 });
    line("ab", "a", "b");
    line("bc", "b", "c");
    const reader = new ItemReader(doc);
    const before = reader.read();
    expect(reader.read()).toBe(before);
    updateItems(doc, new Map([["a", { x: 20 }]]));
    const after = reader.read();
    const same = (id: string) => before.find((item) => item.id === id) === after.find((item) => item.id === id);
    expect(["a", "b", "c", "ab", "bc"].map(same)).toEqual([false, true, true, false, true]);
    expect(after.find((item) => item.id === "ab")).toMatchObject({ startX: 70, endX: 200 });
    deleteItems(doc, ["b"]);
    expect(reader.read().map((item) => item.id)).toEqual(listItems(doc).map((item) => item.id));
  });

  it("AC-1: skips what no page can draw, and stops its watch", () => {
    const doc = new Y.Doc();
    const reader = new ItemReader(doc);
    expect(reader.read()).toEqual([]);
    doc.getMap(NOTES_ROOT).set("n", "text");
    doc.getMap(NOTES_ROOT).set("m", new Y.Map([["x", "far"]]));
    doc.getMap(ELEMENTS_ROOT).set("e", new Y.Map([["kind", "ghost"]]));
    expect(reader.read()).toEqual([]);
    const id = addItem(doc, { kind: "note", x: 0, y: 0 });
    expect(reader.read()).toHaveLength(1);
    // A peer breaks the note, so it goes.
    (doc.getMap(NOTES_ROOT).get(id) as Y.Map<unknown>).set("x", "far");
    expect(reader.read()).toEqual([]);
    reader.stop();
    addItem(doc, { kind: "note", x: 0, y: 0 });
    addItem(doc, { kind: "frame", x: 0, y: 0, w: 100, h: 100 });
    expect(reader.read()).toEqual([]);
  });
});
