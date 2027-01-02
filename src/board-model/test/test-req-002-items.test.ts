import { beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  ELEMENTS_ROOT, NOTES_ROOT, addItem, createElement, createNote, deleteItems, groupItems, hasText, listElements, listItems, listNotes, pasteItems,
  reorderItems, topZ, ungroupItems, updateItems, withGroups, type DepthMove,
} from "../src/index.ts";

const box = { x: 0, y: 0, w: 50, h: 50 };
let doc: Y.Doc;
const ids = () => listItems(doc).map((item) => item.id);
const item = (id: string) => listItems(doc).find((entry) => entry.id === id)!;

beforeEach(() => {
  doc = new Y.Doc();
});

/** Notes and shapes in turn, at heights 1 to n. */
function stack(...names: string[]): void {
  for (const [index, id] of names.entries()) addItem(doc, index % 2 ? { kind: "shape", id, ...box } : { kind: "note", id, x: 0, y: 0 });
}

describe("items treat notes and elements alike (ADR-0112)", () => {
  it("lists both roots from back to front, and old notes by id", () => {
    createNote(doc, { id: "b", x: 0, y: 0 });
    createElement(doc, { id: "c", kind: "text", ...box, z: -1 });
    createElement(doc, { id: "a", kind: "text", ...box });
    expect(ids()).toEqual(["c", "a", "b"]);
    expect(item("b")).toEqual({ kind: "note", tags: "", author: "", id: "b", x: 0, y: 0, w: 200, h: 120, colour: "#ffe58a", text: "", z: 0, group: "", locked: false, by: "", layer: "", named: "", fontSize: 14 });
    expect(hasText(item("b"))).toBe(true);
  });

  it("adds each item on top", () => {
    expect(topZ(doc)).toBe(1);
    stack("z", "y", "x");
    expect(ids()).toEqual(["z", "y", "x"]);
    expect(topZ(doc)).toBe(4);
    addItem(doc, { kind: "text", id: "low", ...box, z: -5 });
    expect(ids()[0]).toBe("low");
  });

  it("changes many items in one update, and skips what is gone or unknown", () => {
    stack("a", "b", "c");
    let updates = 0;
    doc.on("update", () => updates++);
    const count = updateItems(doc, new Map<string, Record<string, unknown>>([
      ["a", { x: 5, fill: "#000000", text: "n" }], ["b", { x: 6, fill: "#000000" }], ["c", { x: 0 }], ["gone", { x: 1 }],
    ]));
    expect([count, updates]).toEqual([2, 1]);
    expect(item("a")).toMatchObject({ x: 5, text: "n" });
    expect(doc.getMap<Y.Map<unknown>>(NOTES_ROOT).get("a")!.has("fill")).toBe(false);
    expect(item("b")).toMatchObject({ x: 6, fill: "#000000" });
  });

  it("counts a change of text only when the text differs", () => {
    stack("a");
    expect(updateItems(doc, new Map([["a", { text: "" }]]))).toBe(0);
    expect(updateItems(doc, new Map([["a", { text: "x" }]]))).toBe(1);
    doc.getMap<Y.Map<unknown>>(NOTES_ROOT).get("a")!.set("text", 4);
    expect(updateItems(doc, new Map([["a", { text: "again" }]]))).toBe(1);
    expect(item("a")).toMatchObject({ text: "again" });
  });

  it.each([["a", { w: 5 }], ["a", { colour: "blue" }], ["a", { colour: 3 }], ["a", { fontSize: 5 }], ["a", { fontSize: 401 }], ["a", { x: "1" }], ["b", { shape: "x" }], ["b", { h: 0 }]])(
    "refuses a bad value on %s %o",
    (id, patch) => {
      stack("a", "b");
      const before = listItems(doc);
      expect(() => updateItems(doc, new Map([[id, patch]]))).toThrow("is not valid");
      expect(listItems(doc)).toEqual(before);
    },
  );

  it("skips an element of a kind from a newer page", () => {
    doc.getMap<unknown>(ELEMENTS_ROOT).set("new", new Y.Map([["kind", "hologram"]]));
    doc.getMap<unknown>(ELEMENTS_ROOT).set("odd", 1);
    expect(updateItems(doc, new Map([["new", { x: 1 }], ["odd", { x: 1 }]]))).toBe(0);
  });

  it("deletes from both roots in one update", () => {
    stack("a", "b", "c");
    let updates = 0;
    doc.on("update", () => updates++);
    expect(deleteItems(doc, ["a", "b", "gone"])).toBe(2);
    expect([ids(), updates]).toEqual([["c"], 1]);
  });

  it("pastes copies on top, in order, with links between the copies", () => {
    stack("a", "b", "c");
    groupItems(doc, ["a", "b"]);
    updateItems(doc, new Map([["a", { locked: true, text: "copy" }]]));
    let updates = 0;
    doc.on("update", () => updates++);
    const [b, a] = pasteItems(doc, [item("b"), item("a")], 10, 20) as [string, string];
    expect(updates).toBe(1);
    expect(ids()).toEqual(["a", "b", "c", a, b]);
    expect(item(a)).toMatchObject({ kind: "note", x: 10, y: 20, locked: false, text: "copy" });
    expect(item(a).group).toBe(item(b).group);
    expect(item(a).group).not.toBe(item("a").group);
    const [alone] = pasteItems(doc, [item("c")], 0, 0);
    expect(item(alone!).group).toBe("");
  });

  it.each<[DepthMove, string[], string]>([
    ["front", ["a", "c"], "bdeac"], ["back", ["e", "c"], "ceabd"], ["forward", ["b"], "acbde"], ["backward", ["d"], "abdce"],
    ["forward", ["a", "b"], "cabde"], ["backward", ["c", "d"], "acdbe"], ["forward", ["e"], "abcde"], ["backward", ["a"], "abcde"], ["front", ["gone"], "abcde"],
  ])("moves %s %o to %s", (move, chosen, order) => {
    stack("a", "b", "c", "d", "e");
    reorderItems(doc, new Set(chosen), move);
    expect(ids().join("")).toBe(order);
  });

  it("writes nothing when no chosen item is left", () => {
    stack("a");
    expect(reorderItems(doc, new Set(["gone"]), "front")).toBe(0);
  });

  it("selects a whole group from one member", () => {
    stack("a", "b", "c", "d");
    const group = groupItems(doc, ["a", "b"]);
    expect([item("a").group, item("b").group, item("c").group]).toEqual([group, group, ""]);
    expect([...withGroups(listItems(doc), ["a"])]).toEqual(["a", "b"]);
    expect([...withGroups(listItems(doc), ["c"])]).toEqual(["c"]);
    ungroupItems(doc, ["a", "b"]);
    expect([...withGroups(listItems(doc), ["a"])]).toEqual(["a"]);
  });

  it("stores only the optional note fields that are valid and set", () => {
    createNote(doc, { id: "n", x: 0, y: 0, z: 0, group: "", locked: false, fontSize: 14 });
    expect(Object.keys(listNotes(doc)[0]!).sort()).toEqual(["colour", "h", "id", "text", "w", "x", "y"]);
    const map = doc.getMap<Y.Map<unknown>>(NOTES_ROOT).get("n")!;
    expect([...map.keys()].sort()).toEqual(["colour", "h", "text", "w", "x", "y"]);
    for (const [field, value] of [["z", 1e13], ["group", 5], ["group", "a b"], ["locked", 1], ["fontSize", 5], ["fontSize", 401], ["z", "1"]] as const) {
      map.set(field, value);
      expect(listNotes(doc)[0]).not.toHaveProperty(field);
    }
    for (const [field, value] of [["z", -1e12], ["group", "g"], ["locked", true], ["fontSize", 6], ["fontSize", 400]] as const) {
      map.set(field, value);
      expect(listNotes(doc)[0]).toHaveProperty(field, value);
    }
    expect(listElements(doc)).toEqual([]);
  });
});
