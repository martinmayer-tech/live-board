import { authorMark, createNote, noteItem, updateItems, type NoteItem } from "board-model";
import { describe, expect, it } from "vitest";
import { describeSelection } from "./describe-items.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { findItems } from "./find-items.ts";

const board = (writer = "Ada"): Harness => {
  const h = createHarness();
  h.editor.writer = writer;
  createNote(h.doc, { id: "a", x: 0, y: 0, author: "Grace", tags: "risk" });
  createNote(h.doc, { id: "b", x: 300, y: 0 });
  return h;
};
const note = (h: Harness, id: string) => h.item(id) as NoteItem;

describe("0000151 req-002-note-tags and req-003-note-author: the editor", () => {
  it("REQ-002 AC-1: adds a tag to each chosen note, takes it off, and takes one step back", () => {
    const h = board();
    h.key("a", { ctrlKey: true });
    h.editor.tag(" idea ", true);
    expect([note(h, "a").tags, note(h, "b").tags]).toEqual(["risk,idea", "idea"]);
    h.editor.tag("risk", false);
    h.editor.tag("  ", true);
    expect([note(h, "a").tags, note(h, "b").tags]).toEqual(["idea", "idea"]);
    h.editor.undo();
    expect(note(h, "a").tags).toBe("risk,idea");
  });

  it("REQ-002 AC-3: the search and a screen reader know tags, writers, and plain words", () => {
    const items = [noteItem({ id: "a", x: 0, y: 0, w: 200, h: 120, text: "- **Late** [plan](https://a.example)", colour: "#ffe58a", tags: "risk,idea", author: "Ada" })];
    for (const words of ["RISK", "ada", "late plan", "a.example"]) expect(findItems(items, words)).toHaveLength(1);
    expect(findItems(items, "grace")).toEqual([]);
    expect(describeSelection(items, items)).toBe("Sticky note: • Late plan. Tags: risk, idea. Written by Ada");
  });

  it("REQ-003 AC-1: signs a new note and a pasted one, and not a shape or a copy", () => {
    const h = board();
    h.editor.setTool({ name: "note" });
    h.drag([[100, 400], [100, 400]]);
    expect(h.item(h.selected()[0] ?? "")).toMatchObject({ kind: "note", author: "Ada", tags: "" });
    h.editor.closeText(true);
    h.editor.select(["a"]);
    h.editor.duplicate();
    expect(h.item(h.selected()[0] ?? "")).toMatchObject({ author: "Grace", tags: "risk" });
    h.editor.pasteFrom({ getData: (type: string) => (type === "text/plain" ? "one\ntwo" : "") } as unknown as DataTransfer);
    expect(h.selected().map((id) => note(h, id).author)).toEqual(["Ada", "Ada"]);
  });

  it("REQ-003 AC-2: nobody signs in private writing, and a person takes a name off", () => {
    const h = board();
    h.editor.author = authorMark("round1", "ada");
    h.editor.setTool({ name: "note" });
    h.drag([[100, 400], [100, 400]]);
    expect(note(h, h.selected()[0] ?? "").author).toBe("");
    h.editor.closeText(true);
    h.editor.select(["a"]);
    h.editor.unsign();
    expect(note(h, "a").author).toBe("");
  });
});

describe("0000151 req-001-styled-text: the text field", () => {
  const open = () => {
    const h = board();
    h.editor.openText("b");
    const field = h.textarea();
    if (!field) throw new Error("no field");
    const write = (value: string, start = value.length, end = value.length) => {
      field.value = value;
      field.setSelectionRange(start, end);
    };
    return { h, field, write };
  };

  it("AC-1 and AC-2: keys mark the text, and Shift with Enter goes on with a list", () => {
    const { h, field, write } = open();
    write("a word", 2, 6);
    field.fire("keydown", { key: "b", ctrlKey: true });
    expect(field.value).toBe("a **word**");
    field.fire("keydown", { key: "i", metaKey: true });
    expect(field.value).toBe("a ***word***");
    write("- one");
    field.fire("keydown", { key: "Enter", shiftKey: true });
    expect(field.value).toBe("- one\n- ");
    field.fire("keydown", { key: "Enter" });
    expect(note(h, "b").text).toBe("- one\n- ");
    expect(h.tools()).toEqual([]);
  });

  it("AC-1: buttons do the same, and never write past the limit", () => {
    const { h, field, write } = open();
    expect(h.tools()).toHaveLength(5);
    write("one");
    h.tools()[2]?.fire("click");
    expect(field.value).toBe("- one");
    write("x".repeat(1999), 0, 1999);
    h.tools()[0]?.fire("click");
    expect(field.value).toHaveLength(1999);
  });

  it("AC-3: an address over chosen words makes a link", () => {
    const { field, write } = open();
    const paste = (text: string) => {
      let stopped = false;
      field.fire("paste", { clipboardData: { getData: () => text }, preventDefault: () => (stopped = true) });
      return stopped;
    };
    write("the plan", 4, 8);
    expect(paste("https://a.example/x")).toBe(true);
    expect(field.value).toBe("the [plan](https://a.example/x)");
    write("the plan", 4, 8);
    expect(paste("words")).toBe(false);
    expect(field.value).toBe("the plan");
  });

  it("AC-1: the name of a frame has no buttons", () => {
    const h = board();
    h.editor.add({ kind: "frame", x: 0, y: 500, w: 400, h: 300 });
    h.editor.openText(h.selected()[0] ?? "");
    expect(h.textarea()).not.toBeNull();
    expect(h.tools()).toEqual([]);
    updateItems(h.doc, new Map());
  });
});
