import { beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addItem, deleteItems, listItems, pasteItems, updateItems, type BoardItem } from "../src/index.ts";

let doc: Y.Doc;
const box = { x: 0, y: 0, w: 50, h: 50 };
const link = (id: string) => (listItems(doc).find((item) => item.id === id) as BoardItem & { link?: string }).link;

beforeEach(() => {
  doc = new Y.Doc();
  addItem(doc, { kind: "frame", id: "home", ...box });
  addItem(doc, { kind: "frame", id: "detail", ...box });
  addItem(doc, { kind: "shape", id: "button", ...box, link: "detail" });
  addItem(doc, { kind: "text", id: "words", ...box, link: "home" });
});

describe("links between objects and frames (ADR-0118)", () => {
  it("holds one id of a frame, and no other value", () => {
    expect([link("button"), link("words")]).toEqual(["detail", "home"]);
    updateItems(doc, new Map([["words", { link: "" }]]));
    expect(link("words")).toBe("");
    expect(() => addItem(doc, { kind: "shape", ...box, link: "a b" })).toThrow();
  });

  it("goes with its frame, and leaves other links alone", () => {
    deleteItems(doc, ["detail"]);
    expect([link("button"), link("words")]).toEqual(["", "home"]);
  });

  it("opens the copy of a frame that was copied with it, and the first frame otherwise", () => {
    const items = listItems(doc);
    const [button] = pasteItems(doc, items.filter((item) => item.id === "button"), 10, 10);
    expect(link(button!)).toBe("detail");
    const both = pasteItems(doc, items.filter((item) => item.id === "button" || item.id === "detail"), 10, 10);
    const copies = listItems(doc).filter((item) => both.includes(item.id));
    const [shape, frame] = [copies.find((item) => item.kind === "shape")!, copies.find((item) => item.kind === "frame")!];
    expect(link(shape.id)).toBe(frame.id);
    expect(frame.id).not.toBe("detail");
  });
});
