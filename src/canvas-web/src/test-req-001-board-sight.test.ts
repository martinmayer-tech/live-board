import { describe, expect, it } from "vitest";
import { addItem, listItems, type BoardItem, type NewItem } from "board-model";
import * as Y from "yjs";
import { inSight, mostTextHeight, readable } from "./board-sight.ts";

const VIEW = { x: 0, y: 0, w: 800, h: 600 };
const make = (input: object): BoardItem => {
  const doc = new Y.Doc();
  addItem(doc, { x: 0, y: 0, w: 100, h: 50, ...input } as NewItem);
  return listItems(doc)[0] as BoardItem;
};

describe("req-001-board-sight: what may show in the view", () => {
  it("AC-1: keeps an object that touches the view, with room for its outline", () => {
    const at = (x: number, y: number) => inSight(make({ kind: "stamp", stamp: "👍", x, y }), VIEW);
    expect([at(0, 0), at(-130, 0), at(-141, 0), at(839, 0), at(841, 0), at(0, -89), at(0, -91), at(0, 641)]).toEqual([true, true, false, true, false, true, false, false]);
  });

  it("AC-1: a wide outline, a long title, and spilled text reach further", () => {
    const shape = (more: object) => inSight(make({ kind: "shape", shape: "rect", x: 850, ...more }), VIEW);
    expect([shape({ strokeWidth: 1 }), shape({ strokeWidth: 8 }), shape({ x: 1_000, y: -900 }), shape({ x: 0, y: -900 }), shape({ x: 0, y: -900, text: "word ".repeat(60) })]).toEqual([false, true, false, false, true]);
    expect([inSight(make({ kind: "frame", x: -300, text: "" }), VIEW), inSight(make({ kind: "frame", x: -300, text: "A long name for a frame" }), VIEW)]).toEqual([false, true]);
    expect(inSight(make({ kind: "note", x: -300, text: "word ".repeat(90), colour: "#ffe58a" }), VIEW)).toBe(false);
  });

  it("AC-1: a connector counts with its line and its label", () => {
    const line = (more: object) => inSight(make({ kind: "connector", x: undefined, y: undefined, w: undefined, h: undefined, ...more }), VIEW);
    expect([line({ fromX: -500, fromY: 100, toX: 900, toY: 100 }), line({ fromX: -500, fromY: 0, toX: -100, toY: 0 }), line({ fromX: -500, fromY: 0, toX: -100, toY: 0, text: "yes" })]).toEqual([true, false, true]);
  });

  it("AC-1: the height of text is never too small", () => {
    expect(mostTextHeight("", 10, 100)).toBe(13);
    expect(mostTextHeight("ten chars!", 10, 100)).toBe(13);
    expect(mostTextHeight("ten chars!!", 10, 100)).toBe(39);
    expect(mostTextHeight("a\nb\nc", 10, 100)).toBe(39);
    expect(mostTextHeight("abc", 10, 1)).toBe(78);
  });

  it("AC-1: text under 3 pixels is a blur, and a stamp always shows", () => {
    const text = make({ kind: "text", text: "a", fontSize: 10 });
    expect([readable(text, 0.3), readable(text, 0.29), readable(make({ kind: "frame" }), 0.2), readable(make({ kind: "stamp", stamp: "👍" }), 0.01)]).toEqual([true, false, false, true]);
  });
});
