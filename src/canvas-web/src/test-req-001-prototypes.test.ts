import { addItem, encodeInk, listItems, type BoardItem, type NewItem } from "board-model";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createHarness } from "./editor-harness.ts";
import { itemSvg, type SvgNode } from "./item-svg.ts";
import { wrapText } from "./item-text.ts";
import { framesInOrder, frameName, hotspots, screenOf } from "./prototype.ts";
import { allTemplates, partItems, templateItems } from "./templates.ts";
import { allParts } from "./wireframes.ts";

/** Each letter is half as wide as the text is high. */
const measure = (text: string, size: number) => (text.length * size) / 2;
const itemsOf = (...items: NewItem[]): BoardItem[] => {
  const doc = new Y.Doc();
  for (const item of items) addItem(doc, item);
  return listItems(doc);
};
const frame = (id: string, x: number, y: number, extra: object = {}): NewItem => ({ kind: "frame", id, x, y, w: 100, h: 200, ...extra });
const flat = (nodes: readonly SvgNode[]): SvgNode[] => nodes.flatMap((node) => [node, ...flat(node.children ?? [])]);
const svg = (item: NewItem) => flat(itemSvg(itemsOf(item)[0]!, measure));
const lines = (nodes: SvgNode[]) => nodes.filter(({ tag }) => tag === "tspan").map(({ text }) => text);

describe("req-001-play-frames: frames as screens (ADR-0118)", () => {
  it("reads frames row by row, and names each one", () => {
    const items = itemsOf(frame("c", 0, 500), frame("b", 200, -20), frame("a", 0, 0, { text: " Home " }), frame("d", 200, 590));
    expect(framesInOrder(items).map(({ id }) => id)).toEqual(["a", "b", "c", "d"]);
    expect(framesInOrder(items).slice(0, 2).map(frameName)).toEqual(["Home", "Frame"]);
    expect(framesInOrder([])).toEqual([]);
  });

  it("shows what touches a frame, and finds what opens another", () => {
    const at = { y: 10, w: 40, h: 40 };
    const items = itemsOf(
      frame("a", 0, 0), frame("b", 50, 0), { kind: "shape", id: "go", x: 80, ...at, link: "b" }, { kind: "text", id: "lost", x: 10, ...at, link: "gone" },
      { kind: "shape", id: "far", x: 400, ...at, link: "b" }, { kind: "note", id: "n", x: 0, ...at, text: "" },
    );
    const [first] = framesInOrder(items);
    expect(screenOf(items, first!).map(({ id }) => id).sort()).toEqual(["a", "go", "lost", "n"]);
    expect(hotspots(items, first!).map(({ item, to }) => [item.id, to.id])).toEqual([["go", "b"]]);
  });

  it("links the prototypes of the gallery all the way", () => {
    for (const template of allTemplates().filter(({ group }) => group === "Prototypes")) {
      const items = templateItems(template);
      const frames = framesInOrder(items);
      const reached = new Set(frames.flatMap((from) => hotspots(items, from).map(({ to }) => to.id)));
      for (const later of frames.slice(1)) expect(reached).toContain(later.id);
      const ids = new Set(items.map(({ id }) => id));
      for (const item of items) if ("link" in item && item.link) expect(ids).toContain(item.link);
    }
  });
});

describe("req-002-wireframes: parts of a screen", () => {
  it("builds each as one thing", () => {
    for (const part of allParts()) {
      const items = partItems(part);
      expect(items, part.id).toHaveLength(part.build().length);
      expect(new Set(items.map((item) => item.group)).size, part.id).toBe(1);
      expect(items.length > 1, part.id).toBe(items[0]!.group !== "");
    }
  });

  it("puts a part under the pointer, and selects it", () => {
    const h = createHarness();
    for (const [part, id] of [["checkbox", ""], ["phone", ""], ["nothing", ""]]) {
      h.editor.setTool({ name: "part", part: part + id! });
      h.drag([[400, 300]]);
    }
    const items = h.items();
    expect(items.map(({ kind }) => kind).sort()).toEqual(["frame", "shape", "text"]);
    const phone = items.find(({ kind }) => kind === "frame")!;
    expect([phone.x + phone.w / 2, phone.y + phone.h / 2]).toEqual([400, 300]);
    expect(h.editor.state.get().tool).toEqual({ name: "select" });
  });

  it("links the selection to a frame, and lets go", () => {
    const h = createHarness();
    const target = addItem(h.doc, frame("a", 500, 0));
    const shape = addItem(h.doc, { kind: "shape", x: 0, y: 0, w: 50, h: 50 });
    h.editor.select([shape]);
    h.editor.link(target);
    expect(h.item(shape)).toMatchObject({ link: "a" });
    h.editor.undo();
    expect(h.item(shape)).toMatchObject({ link: "" });
    h.editor.select([shape]);
    h.editor.link(target);
    h.editor.link("");
    expect(h.item(shape)).toMatchObject({ link: "" });
    expect(h.editor.shown.get().items).toBe(h.items());
  });
});

describe("a linked group", () => {
  it("carries one link, on its largest object", () => {
    const h = createHarness();
    const box = { x: 0, y: 0, h: 50 };
    addItem(h.doc, frame("a", 500, 0));
    const ids = [addItem(h.doc, { kind: "text", ...box, w: 40, group: "g" }), addItem(h.doc, { kind: "shape", ...box, w: 90, group: "g" }), addItem(h.doc, { kind: "text", ...box, w: 20 })];
    h.editor.select(ids);
    h.editor.link("a");
    expect(ids.map((id) => (h.item(id) as { link?: string }).link)).toEqual(["", "a", "a"]);
  });
});

describe("the SVG drawing of items", () => {
  it("breaks text at spaces, and long words where it must", () => {
    const width = (text: string) => text.length;
    expect(wrapText("one two three", 7, width)).toEqual(["one two", "three"]);
    expect(wrapText("abcdefgh ij", 3, width)).toEqual(["abc", "def", "gh", "ij"]);
    expect(wrapText("a\n\nb", 5, width)).toEqual(["a", "", "b"]);
    expect(wrapText("", 5, width)).toEqual([""]);
  });

  it("draws a note with its text, and cuts what doesn't fit", () => {
    const nodes = svg({ kind: "note", x: 10, y: 20, w: 100, h: 40, text: "one\ntwo\nthree", colour: "#ffe58a" });
    expect(nodes[0]).toMatchObject({ tag: "rect", attrs: { x: 10, y: 20, width: 100, height: 40, fill: "#ffe58a" } });
    expect(lines(nodes)).toEqual(["one", "two"]);
    expect(svg({ kind: "note", x: 0, y: 0, text: " " })).toHaveLength(1);
  });

  it("draws shapes with their paint, line, and centred label", () => {
    const nodes = svg({ kind: "shape", x: 10, y: 20, w: 100, h: 50, text: "Hi", bold: true, dashed: true, stroke: "#112233", fill: "none" });
    expect(nodes[0]).toMatchObject({ tag: "polygon", attrs: { points: "10,20 110,20 110,70 10,70", fill: "none", stroke: "#112233", strokeDasharray: "8 6" } });
    expect(nodes[1]).toMatchObject({ tag: "text", attrs: { textAnchor: "middle", fontWeight: 700 } });
    expect(nodes[2]!.attrs).toEqual({ x: 60, y: 49.8 });
    expect(svg({ kind: "shape", x: 0, y: 0, w: 50, h: 50, stroke: "none" })[0]!.attrs).not.toHaveProperty("stroke");
    expect(svg({ kind: "shape", shape: "cylinder", x: 0, y: 0, w: 50, h: 50 }).map(({ tag }) => tag)).toEqual(["polygon", "polyline"]);
  });

  it("puts text at the side that it aligns to", () => {
    const at = (align: "left" | "center" | "right") => svg({ kind: "text", x: 0, y: 0, w: 116, h: 40, text: "a", align })[1]!.attrs["x"];
    expect([at("left"), at("center"), at("right")]).toEqual([8, 58, 108]);
  });

  it("draws connectors with heads, and a ground under the label", () => {
    const line = { kind: "connector", fromX: 0, fromY: 0, toX: 300, toY: 0, route: "straight" } as const;
    expect(svg(line).map(({ tag }) => tag)).toEqual(["polyline", "polyline"]);
    const labelled = svg({ ...line, text: "Yes", endHead: "triangle", dashed: true });
    expect(labelled.map(({ tag }) => tag)).toEqual(["polyline", "polygon", "rect", "text", "tspan"]);
    expect(labelled[2]!.attrs).toMatchObject({ x: 135.5, width: 29 });
    expect(labelled[0]!.attrs["strokeDasharray"]).toBe("8 8");
  });

  it("draws strokes, dots, stamps, and frames", () => {
    const line = encodeInk([{ x: 0, y: 0 }, { x: 100, y: 50 }]);
    expect(svg({ kind: "ink", ...line, highlight: true })[0]).toMatchObject({ tag: "polyline", attrs: { points: "0,0 100,50", opacity: 0.45 } });
    expect(svg({ kind: "ink", ...encodeInk([{ x: 5, y: 5 }]) })[0]!.tag).toBe("circle");
    expect(svg({ kind: "stamp", stamp: "🚀", x: 0, y: 0, w: 50, h: 50 })[0]).toMatchObject({ tag: "text", text: "🚀", attrs: { x: 25 } });
    expect(svg({ kind: "frame", x: 0, y: 0, w: 50, h: 50, fill: "none", text: "Name" })).toEqual([{ tag: "rect", attrs: { x: 0, y: 0, width: 50, height: 50, fill: "none" } }]);
  });
});
