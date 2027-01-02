import { addItem } from "board-model";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "./editor-harness.ts";
import { GridChoice, gridChoice } from "./grid-choice.ts";
import { MAX_LINES, notesFromText } from "./paste-text.ts";

let h: Harness;
beforeEach(() => (h = createHarness()));
afterEach(() => gridChoice().choose({ look: "dots", snap: false }));

describe("REQ-004: many notes at once (ADR-0144)", () => {
  it("makes one note per line, in rows that stay near a square", () => {
    expect(notesFromText("- a\n\n2) b\r\nc").map(({ text, x, y }) => [text, x, y])).toEqual([["a", 0, 0], ["b", 216, 0], ["c", 432, 0]]);
    const many = notesFromText(Array.from({ length: 300 }, (_, i) => `line ${i}`).join("\n"));
    expect([many.length, Math.max(...many.map(({ x }) => x)) / 216 + 1]).toEqual([MAX_LINES, 15]);
    expect(notesFromText("x".repeat(3000))[0]?.text).toHaveLength(2000);
    expect(notesFromText(" \n")).toEqual([]);
  });

  it("adds them in the chosen colour as one step", () => {
    h.editor.setNoteColour("#123abc");
    h.editor.writer = "Sam";
    h.editor.addNotes("one\ntwo");
    expect(h.items()).toMatchObject([{ text: "one", colour: "#123abc", author: "Sam" }, { text: "two", colour: "#123abc" }]);
    expect([h.selected().length, h.editor.state.get().tool.name]).toEqual([2, "select"]);
    h.editor.undo();
    expect(h.items()).toEqual([]);
  });

  it("the note tool follows the colour of the last change", () => {
    const id = addItem(h.doc, { kind: "note", x: 0, y: 0 });
    h.editor.select([id]);
    h.editor.style({ colour: "#b5d6ff" });
    expect(h.editor.state.get().noteColour).toBe("#b5d6ff");
    h.editor.setNoteColour("#a8ebe0");
    h.editor.setTool({ name: "note" });
    h.drag([[500, 400]]);
    expect(h.items()).toMatchObject([{ colour: "#b5d6ff" }, { colour: "#a8ebe0" }]);
  });
});

describe("REQ-004: the grid (ADR-0144)", () => {
  function shelf(start?: string) {
    const kept = new Map(start === undefined ? [] : [["live-board:grid", start]]);
    return { kept, open: () => new GridChoice(() => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) })) };
  }

  it("the browser keeps the choice, and ignores a broken one", () => {
    const { open } = shelf();
    const grid = open();
    expect(grid.state.get()).toEqual({ look: "dots", snap: false });
    grid.choose({ look: "lines" });
    grid.choose({ snap: true });
    expect(open().state.get()).toEqual({ look: "lines", snap: true });
    expect(shelf("stars snap").open().state.get()).toEqual({ look: "dots", snap: false });
    const broken = new GridChoice(() => {
      throw new Error("no storage");
    });
    broken.choose({ look: "none" });
    expect(broken.state.get().look).toBe("none");
  });

  it("a new object, a move, and a resize keep to the grid, and Control lets go", () => {
    gridChoice().choose({ snap: true });
    h.editor.setTool({ name: "shape", shape: "rect" });
    h.drag([[101, 99], [205, 190]]);
    h.key("Escape");
    h.textarea()?.fire("keydown", { key: "Escape" });
    const id = h.items()[0]!.id;
    expect(h.item(id)).toMatchObject({ x: 96, y: 96, w: 112, h: 96 });
    h.drag([[120, 120], [140, 131]]);
    expect(h.item(id)).toMatchObject({ x: 112, y: 112 });
    h.drag([[120, 120], [123, 129]], { ctrlKey: true });
    expect(h.item(id)).toMatchObject({ x: 115, y: 121 });
    const at = { pointerId: 1, button: 0, clientX: 0, clientY: 0 } as PointerEvent;
    h.editor.select([id]);
    h.editor.resize(at, "se", { x: 0, y: 0 });
    h.editor.pointerMove(at, { x: 20, y: 20 });
    h.editor.pointerUp(at);
    const { x, y, w, h: height } = h.item(id);
    expect([(x + w) % 16, (y + height) % 16]).toEqual([0, 0]);
  });
});
