import { beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  LANE_HEAD, LAYERS_ROOT, MAX_LANES, MAX_LANE_NAME, MAX_LAYERS, addLayer, changeFacts, changeLayer, createElement, deleteLayer, joinLanes, laneNames, lanesOf, listItems, listLayers, onLayers,
} from "../src/index.ts";
import { isLanes } from "../src/lanes.ts";
import { copyLayers } from "../src/layers.ts";

let doc: Y.Doc;
beforeEach(() => {
  doc = new Y.Doc();
});
const box = { w: 100, h: 60 };
const loose = { kind: "connector", fromX: 0, fromY: 0, toX: 0, toY: 0 } as const;

describe("req-002-lanes: a frame splits into lanes", () => {
  it("AC-1: names are lines without tabs, up to a limit", () => {
    expect(["", "a", "a\nb", " \n "].map(isLanes)).toEqual([true, true, true, true]);
    expect([1, "a\tb", "a\rb", "x".repeat(MAX_LANE_NAME + 1), Array(MAX_LANES + 1).fill("a").join("\n")].map(isLanes)).toEqual(Array(5).fill(false));
    expect([isLanes("x".repeat(MAX_LANE_NAME)), isLanes(Array(MAX_LANES).fill("a").join("\n"))]).toEqual([true, true]);
    expect([laneNames(""), laneNames("a\nb"), joinLanes([" a  b ", "", "x".repeat(99)]), joinLanes([])]).toEqual([[], ["a", "b"], `a b\n \n${"x".repeat(80)}`, ""]);
  });

  it("AC-1: rows lie under each other with names on the left, and columns beside each other with names on top", () => {
    const frame = { x: 10, y: 20, w: 300, h: 200, lanes: "One\n ", laneSizes: "1,3" };
    expect(lanesOf({ ...frame, laneWay: "rows" })).toEqual([
      { name: "One", x: 10, y: 20, w: 300, h: 50, head: { x: 10, y: 20, w: LANE_HEAD, h: 50 } },
      { name: "", x: 10, y: 70, w: 300, h: 150, head: { x: 10, y: 70, w: LANE_HEAD, h: 150 } },
    ]);
    expect(lanesOf({ ...frame, laneWay: "columns" })).toEqual([
      { name: "One", x: 10, y: 20, w: 75, h: 200, head: { x: 10, y: 20, w: 75, h: LANE_HEAD } },
      { name: "", x: 85, y: 20, w: 225, h: 200, head: { x: 85, y: 20, w: 225, h: LANE_HEAD } },
    ]);
    // A small frame has no room for the whole strip.
    expect([lanesOf({ ...frame, w: 20, laneWay: "rows" })[0]?.head.w, lanesOf({ ...frame, h: 8, laneWay: "columns" })[0]?.head.h]).toEqual([20, 8]);
    expect(lanesOf({ ...frame, lanes: "", laneWay: "rows" })).toEqual([]);
  });

  it("AC-1: a frame stores its lanes, and refuses a way or sizes that aren't any", () => {
    const id = createElement(doc, { kind: "frame", x: 0, y: 0, ...box, lanes: "a\nb", laneWay: "columns", laneSizes: "1,2" });
    expect(listItems(doc).find((item) => item.id === id)).toMatchObject({ lanes: "a\nb", laneWay: "columns", laneSizes: "1,2" });
    for (const wrong of [{ lanes: "a\tb" }, { laneWay: "across" }, { laneSizes: "x" }]) expect(() => changeFacts(doc, [{ id, ...wrong }])).toThrow();
  });
});

describe("req-002-layers: a board has layers", () => {
  it("AC-3: layers have names, and keep the order in which people add them", () => {
    const first = addLayer(doc, " Plan ", 2);
    const second = addLayer(doc, "Notes", 1);
    expect(listLayers(doc)).toEqual([{ id: second, name: "Notes", hidden: false, locked: false, at: 1 }, { id: first, name: "Plan", hidden: false, locked: false, at: 2 }]);
    changeLayer(doc, first, { hidden: true });
    changeLayer(doc, first, { locked: true, name: "  " });
    changeLayer(doc, second, { name: "Words" });
    changeLayer(doc, "nobody", { name: "x" });
    expect(listLayers(doc).map(({ name, hidden, locked }) => [name, hidden, locked])).toEqual([["Words", false, false], ["Plan", true, false]]);
    expect(() => addLayer(doc, "\u200b ")).toThrow("a layer needs a name");
  });

  it("AC-3: two layers of one moment keep one order, and a board holds a limited number", () => {
    for (let i = 0; i < MAX_LAYERS; i++) addLayer(doc, "x", 5);
    const ids = listLayers(doc).map(({ id }) => id);
    expect(ids).toEqual([...ids].sort());
    expect(() => addLayer(doc, "more")).toThrow(`a board holds at most ${MAX_LAYERS} layers`);
    doc.getMap(LAYERS_ROOT).set("zz", { name: "late", at: 9 });
    expect(listLayers(doc)).toHaveLength(MAX_LAYERS);
  });

  it("AC-3: what another page stored wrongly is no layer", () => {
    const root = doc.getMap(LAYERS_ROOT);
    const wrong = [null, 5, {}, { name: "", at: 1 }, { name: " a ", at: 1 }, { name: 4, at: 1 }, { name: "a" }, { name: "a", at: Number.NaN }, "text"];
    wrong.forEach((value, i) => root.set(`w${i}`, value));
    root.set("not an id!", { name: "a", at: 1 });
    root.set("good", { name: "a", at: 1, hidden: "yes", locked: 1 });
    expect(listLayers(doc)).toEqual([{ id: "good", name: "a", hidden: false, locked: false, at: 1 }]);
    const copy = new Y.Doc();
    copyLayers(doc, copy);
    expect([...copy.getMap(LAYERS_ROOT)]).toEqual([["good", { name: "a", hidden: false, locked: false, at: 1 }]]);
  });

  function two() {
    const layer = addLayer(doc, "L");
    createElement(doc, { id: "a", kind: "shape", x: 0, y: 0, ...box, layer });
    createElement(doc, { id: "b", kind: "shape", x: 300, y: 0, ...box });
    createElement(doc, { id: "c", kind: "shape", x: 600, y: 0, ...box, layer: "gone" });
    createElement(doc, { id: "ab", ...loose, from: "a", to: "b" });
    createElement(doc, { id: "ba", ...loose, from: "b", to: "a" });
    createElement(doc, { id: "bc", ...loose, from: "b", to: "c" });
    return { layer, shown: () => onLayers(listItems(doc), listLayers(doc)) };
  }

  it("AC-3: a hidden layer hides its objects and the lines to them, and a locked one locks them", () => {
    const { layer, shown } = two();
    const all = listItems(doc);
    expect(onLayers(all, listLayers(doc))).toBe(all);
    changeLayer(doc, layer, { hidden: true });
    expect(shown().map(({ id }) => id).sort()).toEqual(["b", "bc", "c"]);
    changeLayer(doc, layer, { hidden: false, locked: true });
    expect(shown().filter(({ locked }) => locked).map(({ id }) => id)).toEqual(["a"]);
    expect(listItems(doc).some(({ locked }) => locked)).toBe(false);
  });

  it("AC-3: an agent can't change an object of a locked layer, but can take it out", () => {
    const { layer } = two();
    changeFacts(doc, [{ id: "a", text: "one" }]);
    changeLayer(doc, layer, { locked: true });
    expect(() => changeFacts(doc, [{ id: "a", text: "two" }])).toThrow("the layer of the item is locked");
    changeFacts(doc, [{ id: "a", text: "three", layer: "" }, { id: "b", text: "four" }]);
    expect(listItems(doc).find(({ id }) => id === "a")).toMatchObject({ text: "three", layer: "" });
  });

  it("AC-3: a deleted layer leaves its objects", () => {
    const { layer } = two();
    deleteLayer(doc, layer);
    expect([listLayers(doc), listItems(doc).map((item) => item.layer).filter(Boolean)]).toEqual([[], ["gone"]]);
    expect(listItems(doc)).toHaveLength(6);
  });
});
