import { describe, expect, it } from "vitest";
import type { NoteItem } from "board-model";
import { noteItem } from "board-model";
import { selectionKey } from "./board-input.ts";
import { itemAt } from "./item-shape.ts";

function note(id: string, x: number, y: number, w = 100, h = 100): NoteItem {
  return noteItem({ id, x, y, w, h, text: "", colour: "#ffeb99" });
}

describe("req-002-note-selection: pure selection rules", () => {
  it("AC-1: a press selects the top note, and a press on empty board selects none", () => {
    const notes = [note("a", 0, 0), note("b", 50, 50)];

    expect(itemAt(notes, { x: 60, y: 60 })?.id).toBe("b");
    expect(itemAt(notes, { x: 10, y: 10 })?.id).toBe("a");
    expect(itemAt(notes, { x: 100, y: 100 })?.id).toBe("b");
    expect(itemAt(notes, { x: 200, y: 10 })).toBeUndefined();
    expect(itemAt([], { x: 0, y: 0 })).toBeUndefined();
  });

  it("AC-2: with a selection, Delete and Backspace delete, and Escape clears", () => {
    expect(selectionKey("Delete", 1)).toBe("delete");
    expect(selectionKey("Backspace", 1)).toBe("delete");
    expect(selectionKey("Escape", 1)).toBe("clear");
    expect(selectionKey("a", 1)).toBeNull();
  });

  it("AC-3: with no selection, no key acts", () => {
    expect(selectionKey("Delete", 0)).toBeNull();
    expect(selectionKey("Backspace", 0)).toBeNull();
    expect(selectionKey("Escape", 0)).toBeNull();
  });
});
