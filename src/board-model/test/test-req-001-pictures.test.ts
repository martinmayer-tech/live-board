import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { MAX_ALT_LENGTH, addItem, itemsToJson, listItems, picturesFromJson, updateItems } from "../src/index.ts";

const ID = "aB3_-".repeat(9).slice(0, 43);
const box = { x: 0, y: 0, w: 10, h: 10 };

describe("pictures on a board (ADR-0120)", () => {
  it("holds the hash of a picture, and words for it", () => {
    const doc = new Y.Doc();
    const id = addItem(doc, { kind: "image", picture: ID, ...box });
    expect(listItems(doc)).toMatchObject([{ kind: "image", picture: ID, alt: "", link: "" }]);
    updateItems(doc, new Map([[id, { alt: "x".repeat(MAX_ALT_LENGTH) }]]));
    expect(() => updateItems(doc, new Map([[id, { alt: "x".repeat(MAX_ALT_LENGTH + 1) }]]))).toThrow("alt is not valid");
    for (const picture of ["", ID.slice(1), `${ID}a`, `${ID.slice(1)}/`]) expect(() => addItem(doc, { kind: "image", picture, ...box })).toThrow("picture is not valid");
  });

  it("carries pictures in a file, and reads only good ones", () => {
    const address = "data:image/png;base64,AAAA";
    expect(itemsToJson([])).not.toContain("pictures");
    expect([...picturesFromJson(itemsToJson([], { [ID]: address }))]).toEqual([[ID, address]]);
    const other = (n: number) => `${ID.slice(2)}${n}x`;
    const bad = { short: address, [other(1)]: 5, [other(2)]: "data:image/svg+xml;base64,AAAA", [other(3)]: "https://example.com/a.png", [other(4)]: `${address}"` };
    expect([...picturesFromJson(JSON.stringify({ pictures: bad }))]).toEqual([]);
    for (const json of ["no json", "null", "5", "{}", '{"pictures":null}', '{"pictures":"text"}']) expect(picturesFromJson(json).size).toBe(0);
  });
});
