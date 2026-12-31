import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { BOARD_FORMAT, MAX_IMPORT_ITEMS, addItem, itemsFromJson, itemsToJson, listItems } from "../src/index.ts";

const box = { x: 0, y: 0, w: 5, h: 5 };

describe("boards travel as JSON (ADR-0112)", () => {
  it("brings every item back as it was", () => {
    const doc = new Y.Doc();
    addItem(doc, { kind: "note", x: 1, y: 2, text: "n" });
    addItem(doc, { kind: "shape", ...box, shape: "star", text: "s" });
    expect(itemsFromJson(itemsToJson(listItems(doc)))).toEqual(listItems(doc));
  });

  it.each(["", "null", "3", "[]", '{"format":"other","items":[]}', `{"format":"${BOARD_FORMAT}","items":{}}`])("is undefined for %s", (text) => {
    expect(itemsFromJson(text)).toBeUndefined();
  });

  it("drops what the schema refuses, and items past the cap", () => {
    const items = [null, 4, { kind: "shape" }, { kind: "text", id: "ok", ...box }, { kind: "text", id: "ok", ...box }, { kind: "x", ...box }];
    expect(itemsFromJson(JSON.stringify({ format: BOARD_FORMAT, items }))?.map((item) => item.id)).toEqual(["ok"]);
    const many = Array.from({ length: MAX_IMPORT_ITEMS + 1 }, (_, i) => ({ kind: "text", id: `t${i}`, ...box }));
    expect(itemsFromJson(JSON.stringify({ format: BOARD_FORMAT, items: many }))).toHaveLength(MAX_IMPORT_ITEMS);
  });
});
