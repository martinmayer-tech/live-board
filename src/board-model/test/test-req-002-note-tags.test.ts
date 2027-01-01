import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addFacts, changeFacts, createNote, fieldsOfKind, itemsFromJson, itemsToJson, joinTags, listFacts, listItems, listNotes, rebuildBoard, tagsOf, updateItems } from "../src/index.ts";

describe("0000151 req-002-note-tags and req-003-note-author", () => {
  it("REQ-002 AC-1: cleans tags, and keeps five", () => {
    expect(joinTags([" risk ", "Risk", "", "a,b", "two\nlines", "x".repeat(30)])).toBe(`risk,a b,two lines,${"x".repeat(24)}`);
    expect(joinTags([`  ${"y".repeat(24)}`, `${"z".repeat(23)} end`, "a , b"])).toBe(`${"y".repeat(24)},${"z".repeat(23)},a b`);
    expect(tagsOf(joinTags(["1", "2", "3", "4", "5", "6"]))).toEqual(["1", "2", "3", "4", "5"]);
    expect([tagsOf(""), joinTags([])]).toEqual([[], ""]);
  });

  it("REQ-002 AC-1: a note keeps its tags and its writer through a copy, a reset, and a file", () => {
    const doc = new Y.Doc();
    const id = createNote(doc, { x: 0, y: 0, tags: "risk,idea", author: "Ada" });
    expect(listNotes(doc)[0]).toMatchObject({ id, tags: "risk,idea", author: "Ada" });
    expect(listNotes(rebuildBoard(doc))[0]).toMatchObject({ tags: "risk,idea", author: "Ada" });
    expect(itemsFromJson(itemsToJson(listItems(doc)))?.[0]).toMatchObject({ tags: "risk,idea", author: "Ada" });
    updateItems(doc, new Map([[id, { tags: "", author: "" }]]));
    expect(listItems(doc)[0]).toMatchObject({ tags: "", author: "" });
  });

  it("REQ-002 AC-1: a bad value reads as none", () => {
    const doc = new Y.Doc();
    createNote(doc, { x: 0, y: 0, tags: "a,,b", author: "A\nB" });
    expect(listNotes(doc)[0]).not.toHaveProperty("tags");
    expect(listNotes(doc)[0]).not.toHaveProperty("author");
    const id = listNotes(doc)[0]?.id ?? "";
    expect(() => updateItems(doc, new Map([[id, { tags: "a,A" }]]))).toThrow("tags is not valid");
  });

  it("REQ-003 AC-3: an agent sets tags, reads the writer, and signs with its own name alone", () => {
    const doc = new Y.Doc();
    const [id = ""] = addFacts(doc, [{ kind: "note", x: 0, y: 0, tags: "bot" }, { kind: "shape", x: 300, y: 0 }], "Planner");
    expect(listFacts(doc)[0]).toMatchObject({ tags: "bot", author: "Planner" });
    expect(fieldsOfKind("note")).toContain("tags");
    expect(fieldsOfKind("note")).not.toContain("author");
    expect(() => changeFacts(doc, [{ id, author: "Ada" }])).toThrow("a note has no field author");
    expect(() => addFacts(doc, [{ kind: "note", x: 0, y: 0, author: "Ada" }], "Planner")).toThrow("no field author");
  });
});
