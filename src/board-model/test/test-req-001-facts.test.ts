import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  AGENT_KINDS, BoardModelError, addFacts, addItem, authorMark, changeFacts, factsOf, fieldsOfKind, groupItems, listFacts, listItems, listOpenNotes, readSession, setPrivate, updateItems, type ItemPatch,
} from "../src/index.ts";

const items = (doc: Y.Doc, ids: string[]) => ids.map((id) => listItems(doc).find((item) => item.id === id));
const add = (...inputs: ItemPatch[]) => {
  const doc = new Y.Doc();
  return { doc, ids: addFacts(doc, inputs) };
};
const note = { kind: "note", x: 0, y: 0 };

describe("req-001-facts: objects as an agent reads and writes them", () => {
  it("AC-1: a fact leaves out defaults, the height, and who wrote it", () => {
    const doc = new Y.Doc();
    const id = addItem(doc, { kind: "shape", x: 1, y: 2, w: 30, h: 40, text: "Hi", z: 9, by: "someone", dashed: true });
    expect(listItems(doc).map(factsOf)).toEqual([{ id, kind: "shape", x: 1, y: 2, w: 30, h: 40, text: "Hi", dashed: true }]);
    const line = addItem(doc, { kind: "connector", from: id, fromX: 0, fromY: 0, toX: 131, toY: 22 });
    expect(listFacts(doc)[1]).toEqual({ id: line, kind: "connector", x: 31, y: 22, w: 100, h: 0, from: id, fromX: 0, fromY: 0, toX: 131, toY: 22 });
  });

  it("AC-1: each kind has sizes of its own, and a given size wins", () => {
    const { doc, ids } = add({ kind: "shape", x: 0, y: 0 }, { kind: "text", x: 0, y: 0 }, { kind: "frame", x: 0, y: 0 }, { kind: "stamp", x: 0, y: 0 }, note, { kind: "shape", x: 0, y: 0, w: 5, h: 6 });
    expect(items(doc, ids).map((item) => [item?.w, item?.h])).toEqual([[160, 100], [240, 40], [800, 600], [48, 48], [200, 120], [5, 6]]);
  });

  it("AC-1: names count inside one call, and ids of the board outside it", () => {
    const { doc, ids: [old, home] } = add({ ...note, id: "a", x: 1000, w: 100, h: 60 }, { kind: "frame", id: "home", x: 0, y: 0 });
    const ids = addFacts(doc, [
      { kind: "connector", from: "a", to: old, fromX: 1, toY: 1 }, { ...note, id: "a", x: 0 }, { kind: "shape", x: 0, y: 0, link: "f" }, { kind: "frame", id: "f", x: 0, y: 0 },
      { kind: "text", x: 0, y: 0, link: home }, { kind: "connector", from: "", fromX: 1, fromY: 2, toX: 3, toY: 4 },
    ]);
    const [line, fresh, button, frame, text, loose] = items(doc, ids);
    expect(new Set([...ids, old, "a", "f"]).size).toBe(9);
    // An end rests at the middle of its object, so it stays near when the object goes.
    expect(line).toMatchObject({ from: fresh?.id, to: old, fromX: 100, fromY: 60, toX: 1050, toY: 30 });
    expect([button, text]).toMatchObject([{ link: frame?.id }, { link: home }]);
    expect(loose).toMatchObject({ from: "", to: "", fromX: 1, toY: 4 });
  });

  it("AC-1: later objects lie on top, and groups get names of their own", () => {
    const { doc, ids: [first] } = add({ ...note, group: "g" });
    const ids = addFacts(doc, [{ ...note, group: "g" }, { ...note, group: "g" }, { ...note, group: "other" }, { ...note, group: "" }]);
    expect(listItems(doc).map((item) => item.id)).toEqual([first, ...ids]);
    const groups = items(doc, [first as string, ...ids]).map((item) => item?.group);
    expect([groups[1] === groups[2], new Set(groups).size, groups[4]]).toEqual([true, 4, ""]);
    expect(groups).not.toContain("g");
  });

  it("AC-1: a bad object names itself and its fault", () => {
    const cases: [ItemPatch[], string][] = [
      [[note, { kind: "blob", x: 0, y: 0 }], "item 2: kind is not valid"], [[{ x: 0, y: 0 }], "item 1: kind is not valid"], [[{ ...note, kind: "image" }], "item 1: kind is not valid"],
      [[{ ...note, kind: "toString" }], "item 1: kind is not valid"],
      [[{ kind: "note", x: 0 }], "item 1: it needs x and y"], [[{ kind: "note", y: 0, x: "0" }], "item 1: it needs x and y"],
      [[{ ...note, id: "a b" }], "item 1: id is not valid"], [[{ ...note, id: 7 }], "item 1: id is not valid"], [[{ ...note, id: "a" }, { ...note, id: "a" }], "item 2: another item has the same id"],
      [[{ ...note, z: 4 }], "item 1: a note has no field z"], [[{ ...note, by: "x" }], "item 1: a note has no field by"], [[{ ...note, ["f".repeat(99)]: 1 }], `item 1: a note has no field ${"f".repeat(40)}`],
      [[{ ...note, colour: "red" }], "item 1: colour is not valid"], [[{ kind: "shape", x: 0, y: 0, link: "gone" }], "item 1: link names no item"],
      [[{ kind: "connector", from: "gone", toX: 0, toY: 0 }], "item 1: from names no item"], [[{ kind: "connector", fromX: 0, fromY: 0, to: 5 }], "item 1: to names no item"],
      [[{ kind: "connector", fromX: 0, fromY: 0, toX: 0 }], "item 1: toY is not valid"],
      [[{ ...note, x: 2e9 }], "item 1: x is not valid"],
    ];
    for (const [inputs, message] of cases) {
      expect(() => add(...inputs)).toThrow(new BoardModelError(message));
    }
  });

  it("AC-1: changes land together, and a lock holds until a change names it", () => {
    const { doc, ids } = add(note, { kind: "shape", x: 0, y: 0, locked: true }, { kind: "connector", fromX: 0, fromY: 0, toX: 9, toY: 9 });
    const [a, b, line] = ids as [string, string, string];
    let updates = 0;
    doc.on("update", () => updates++);
    changeFacts(doc, [{ id: a, x: 5, text: "Moved" }, { id: b, locked: false, fill: "none" }, { id: line, from: a, to: "" }]);
    expect(updates).toBe(1);
    expect(items(doc, ids)).toMatchObject([{ x: 5, text: "Moved" }, { locked: false, fill: "none" }, { from: a, to: "" }]);
    changeFacts(doc, [{ id: b, locked: true }]);
    const cases: [Parameters<typeof changeFacts>[1], string][] = [
      [[{ id: a, x: 9 }, { id: "gone", x: 0 }], "item 2: id names no item"], [[{ id: a, x: 9 }, { id: a, y: 1 }], "item 2: another change has the same id"], [[{ id: b, x: 9 }], "item 1: the item is locked"],
      [[{ id: a, route: "elbow" }], "item 1: a note has no field route"], [[{ id: a, w: 1 }], "item 1: w is not valid"], [[{ id: line, to: "gone" }], "item 1: to names no item"], [[{ id: line, from: "gone" }], "item 1: from names no item"],
    ];
    for (const [changes, message] of cases) expect(() => changeFacts(doc, changes)).toThrow(new BoardModelError(message));
    changeFacts(doc, [{ id: b, locked: false }]);
    expect(() => changeFacts(doc, [{ id: b, link: "gone" }])).toThrow(new BoardModelError("item 1: link names no item"));
    expect(items(doc, ids)).toMatchObject([{ x: 5 }, { x: 0 }, {}]);
  });

  it("AC-3: private writing stays out until the round ends", () => {
    const { doc, ids: [open, hidden, shape] } = add(note, note, { kind: "shape", x: 0, y: 0 });
    setPrivate(doc, true);
    const by = authorMark(readSession(doc).round, "ada");
    updateItems(doc, new Map([[hidden as string, { by }], [shape as string, { by }]]));
    expect([listFacts(doc).map((item) => item.id), listOpenNotes(doc).map((item) => item.id)]).toEqual([[open], [open]]);
    setPrivate(doc, false);
    expect([listFacts(doc).length, listOpenNotes(doc).length]).toEqual([3, 2]);
  });

  it("AC-1: the kinds and their fields leave out what the server sets", () => {
    expect(AGENT_KINDS).toEqual(["note", "shape", "text", "table", "card", "frame", "ink", "stamp", "icon", "code", "doc", "web", "connector"]);
    expect(fieldsOfKind("stamp")).toEqual(["x", "y", "w", "h", "group", "locked", "layer", "stamp"]);
    expect(fieldsOfKind("note")).toContain("colour");
    const doc = new Y.Doc();
    const id = addItem(doc, note as never);
    groupItems(doc, [id]);
    expect(listFacts(doc)[0]).toHaveProperty("group");
  });
});
