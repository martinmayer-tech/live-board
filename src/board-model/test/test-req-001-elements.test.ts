import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  ELEMENTS_ROOT, KINDS, MAX_ELEMENT_SIZE, NOTES_ROOT, beginTextEdit, createElement, createNote, isElementKind, listElements, listNotes, rebuildBoard,
  reapplyNotes, rulesOf, updateItems,
} from "../src/index.ts";

const box = { x: 1, y: 2, w: 30, h: 40 };
const raw = (doc: Y.Doc, id: string) => doc.getMap<Y.Map<unknown>>(ELEMENTS_ROOT).get(id)!;

describe("elements hold a declared set of fields (ADR-0112)", () => {
  it("fills each field that the caller leaves out, and stores only what differs", () => {
    const doc = new Y.Doc();
    const id = createElement(doc, { kind: "shape", ...box, stroke: "none", text: "a" });
    expect(id).toMatch(/^[\w-]{21}$/);
    expect(listElements(doc)).toEqual([{
      id, kind: "shape", ...box, z: 0, group: "", locked: false, by: "", layer: "", named: "", link: "", text: "a", textColour: "#1f2328", fontSize: 16, align: "center",
      bold: false, shape: "rect", fill: "#ffffff", stroke: "none", strokeWidth: 2, dashed: false,
    }]);
    expect([...raw(doc, id).keys()].sort()).toEqual(["h", "kind", "stroke", "text", "w", "x", "y"]);
  });

  it("gives a text block its own look", () => {
    const doc = new Y.Doc();
    createElement(doc, { kind: "text", id: "t", ...box });
    expect(listElements(doc)[0]).toMatchObject({ id: "t", align: "left", fontSize: 24, text: "" });
  });

  const bad: [string, Record<string, unknown>][] = [
    ["kind", { kind: "nope" }], ["kind", { kind: "toString" }], ["kind", { kind: 3 }], ["id", { id: "a b" }], ["x", { x: 1e9 + 1 }], ["y", { y: -1e9 - 1 }], ["x", { x: Number.NaN }],
    ["w", { w: 0.5 }], ["h", { h: MAX_ELEMENT_SIZE + 1 }], ["w", { w: undefined }], ["fill", { fill: "red" }], ["fill", { fill: 1 }], ["textColour", { textColour: "none" }],
    ["textColour", { textColour: 5 }], ["strokeWidth", { strokeWidth: 41 }], ["strokeWidth", { strokeWidth: "2" }], ["dashed", { dashed: 1 }], ["shape", { shape: "blob" }], ["group", { group: "a b" }],
    ["group", { group: 4 }], ["text", { text: "x".repeat(2001) }], ["text", { text: 7 }], ["extra", { extra: 1 }], ["z", { z: 1e13 }],
  ];
  it.each(bad)("refuses a bad %s", (field, change) => {
    const doc = new Y.Doc();
    expect(() => createElement(doc, { kind: "shape", ...box, ...change })).toThrow(`${field} is not valid`);
    expect(listElements(doc)).toEqual([]);
  });

  it("takes each limit itself", () => {
    const doc = new Y.Doc();
    const input = { kind: "shape", x: -1e9, y: 1e9, w: 1, h: MAX_ELEMENT_SIZE, strokeWidth: 0, fontSize: 400, text: "x".repeat(2000), group: "g" } as const;
    createElement(doc, { id: "a", ...input });
    expect(listElements(doc)[0]).toMatchObject(input);
  });

  it("refuses an id that a note or an element holds", () => {
    const doc = new Y.Doc();
    createNote(doc, { id: "n", x: 0, y: 0 });
    createElement(doc, { id: "e", kind: "text", ...box });
    for (const id of ["n", "e"]) expect(() => createElement(doc, { id, kind: "text", ...box })).toThrow(`element already exists: ${id}`);
  });

  it("reads around what a peer broke", () => {
    const doc = new Y.Doc();
    const id = createElement(doc, { kind: "shape", ...box, text: "hi" });
    raw(doc, id).set("fill", "url(x)");
    raw(doc, id).set("text", "plain");
    expect(listElements(doc)[0]).toMatchObject({ fill: "#ffffff", text: "" });
    raw(doc, id).set("x", "far");
    expect(listElements(doc)).toEqual([]);
    raw(doc, id).set("x", 0);
    raw(doc, id).set("kind", "ghost");
    expect(listElements(doc)).toEqual([]);
    const root = doc.getMap<unknown>(ELEMENTS_ROOT);
    root.clear();
    root.set("a", 5);
    const odd = new Y.Map([["kind", "text"], ...Object.entries(box)] as [string, unknown][]);
    root.set("not an id", odd);
    expect(listElements(doc)).toEqual([]);
  });

  it("knows its kinds", () => {
    expect(isElementKind("shape")).toBe(true);
    expect(isElementKind("note")).toBe(false);
    expect(rulesOf("text").map(([field]) => field)).toEqual(Object.keys(KINDS.text));
  });

  it("edits the text of an element live, and refuses a deleted one", () => {
    const doc = new Y.Doc();
    const id = createElement(doc, { kind: "shape", ...box, text: "one two" });
    const edit = beginTextEdit(doc, id);
    updateItems(doc, new Map([[id, { text: "one two!" }]]));
    expect(edit.commit("1 two")).toBe(true);
    expect(listElements(doc)[0]).toMatchObject({ text: "1 two!" });
    const late = beginTextEdit(doc, id);
    doc.getMap(ELEMENTS_ROOT).delete(id);
    expect(late.commit("x")).toBe(false);
  });
});

describe("a history reset carries every item (ADR-0112)", () => {
  it("copies elements and the optional fields of notes, and leaves out what nobody can draw", () => {
    const doc = new Y.Doc();
    createNote(doc, { id: "n", x: 0, y: 0, z: 4, group: "g", locked: true, fontSize: 30 });
    createElement(doc, { id: "s", kind: "shape", ...box, text: "bold", fill: "#ff0000", bold: true });
    (raw(doc, "s").get("text") as Y.Text).format(0, 2, { bold: true });
    raw(doc, "s").set("junk", 1);
    raw(doc, "s").set("dashed", "yes");
    doc.getMap<unknown>(ELEMENTS_ROOT).set("bad", 1);
    const next = rebuildBoard(doc);
    expect(listNotes(next)).toEqual(listNotes(doc));
    expect(listNotes(next)[0]).toMatchObject({ z: 4, group: "g", locked: true, fontSize: 30 });
    expect(listElements(next)).toEqual(listElements(doc));
    expect((raw(next, "s").get("text") as Y.Text).toDelta()).toHaveLength(2);
    expect([...raw(next, "s").keys()].sort()).toEqual(["bold", "fill", "h", "kind", "text", "w", "x", "y"]);
    expect(next.getMap(ELEMENTS_ROOT).size).toBe(1);
  });

  it("writes back only the elements that differ", () => {
    const local = new Y.Doc();
    for (const id of ["same", "moved", "gone", "changed"]) createElement(local, { id, kind: "text", ...box, text: id });
    const target = rebuildBoard(local);
    updateItems(local, new Map([["moved", { x: 9, text: "new" }]]));
    target.getMap(ELEMENTS_ROOT).delete("gone");
    raw(target, "changed").set("kind", "shape");
    const pending = [...listElements(local), { id: "bad", kind: "text" }, { id: "odd", kind: "ghost" }] as Parameters<typeof reapplyNotes>[1];
    expect(reapplyNotes(target, pending)).toBe(3);
    expect(listElements(target).sort((a, b) => (a.id < b.id ? -1 : 1))).toEqual(listElements(local).sort((a, b) => (a.id < b.id ? -1 : 1)));
    expect(reapplyNotes(target, pending)).toBe(0);
  });

  it("keeps the tail of a text that merged past the limit", () => {
    const doc = new Y.Doc();
    createElement(doc, { id: "t", kind: "text", ...box, text: "x".repeat(2000) });
    (raw(doc, "t").get("text") as Y.Text).insert(2000, "tail");
    expect(listElements(doc)[0]).toMatchObject({ text: "x".repeat(2000) });
    expect(reapplyNotes(doc, listElements(doc))).toBe(0);
    expect((raw(doc, "t").get("text") as Y.Text).length).toBe(2004);
  });

  it("puts the optional fields of a note back, and takes away the ones it lost", () => {
    const local = new Y.Doc();
    createNote(local, { id: "n", x: 0, y: 0, z: 2 });
    const target = new Y.Doc();
    createNote(target, { id: "n", x: 0, y: 0, z: 9, locked: true });
    expect(reapplyNotes(target, listNotes(local))).toBe(1);
    expect(listNotes(target)).toEqual(listNotes(local));
    expect(target.getMap<Y.Map<unknown>>(NOTES_ROOT).get("n")!.has("locked")).toBe(false);
  });
});
