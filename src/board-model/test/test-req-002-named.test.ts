import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addItem, itemsFromJson, itemsToJson, listItems, pasteItems, readItem, updateItems, BoardModelError, MAX_MENTIONS } from "../src/index.ts";

describe("0000164 REQ-002: the people whom an object names (ADR-0148)", () => {
  const setup = () => {
    const doc = new Y.Doc();
    addItem(doc, { kind: "note", id: "n", x: 0, y: 0 });
    addItem(doc, { kind: "shape", id: "s", x: 0, y: 0, w: 10, h: 10 });
    return doc;
  };
  const name = (doc: Y.Doc, id: string, named: string) => updateItems(doc, new Map([[id, { named }]]));

  it("starts with nobody, and keeps the accounts that someone wrote", () => {
    const doc = setup();
    expect(listItems(doc).map(({ named }) => named)).toEqual(["", ""]);
    name(doc, "n", "ada bo");
    name(doc, "s", "bo");
    expect([readItem(doc, "n")?.named, readItem(doc, "s")?.named, readItem(doc, "gone")]).toEqual(["ada bo", "bo", undefined]);
    name(doc, "n", "");
    expect(readItem(doc, "n")?.named).toBe("");
  });

  it("refuses what is no list of accounts, and too many of them", () => {
    const doc = setup();
    const many = (count: number) => Array.from({ length: count }, (_, i) => `p${i}`).join(" ");
    for (const wrong of ["a  b", " a", "a ", "<a>", many(MAX_MENTIONS + 1)]) {
      expect(() => name(doc, "n", wrong), wrong).toThrow(BoardModelError);
      expect(() => name(doc, "s", wrong), wrong).toThrow(BoardModelError);
    }
    name(doc, "n", many(MAX_MENTIONS));
    expect(readItem(doc, "n")?.named.split(" ")).toHaveLength(MAX_MENTIONS);
  });

  it("reads a wrong value from another page as nobody", () => {
    const doc = setup();
    for (const [root, id] of [["notes", "n"], ["elements", "s"]] as const) {
      doc.getMap<Y.Map<unknown>>(root).get(id)?.set("named", 5);
      expect(readItem(doc, id)?.named).toBe("");
    }
  });

  it("calls nobody from a copy or a file", () => {
    const doc = setup();
    name(doc, "n", "ada");
    name(doc, "s", "ada");
    const file = itemsToJson(listItems(doc));
    expect([file.includes("ada"), itemsFromJson(file)?.map(({ named }) => named)]).toEqual([false, ["", ""]]);
    const copies = pasteItems(doc, listItems(doc), 10, 10);
    expect(copies.map((id) => readItem(doc, id)?.named)).toEqual(["", ""]);
  });
});
