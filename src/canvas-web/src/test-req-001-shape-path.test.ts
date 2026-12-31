import { describe, expect, it } from "vitest";
import { SHAPES, listItems, addItem, type BoardItem } from "board-model";
import * as Y from "yjs";
import { insidePolygon, unionOf } from "./geometry.ts";
import { hitItem, itemAt, itemsIn } from "./item-shape.ts";
import { dashes, roundedRect, shapeDetails, shapeOutline } from "./shape-path.ts";

const around = (points: { x: number; y: number }[]) => unionOf(points.map(({ x, y }) => ({ x, y, w: 0, h: 0 })))!;

describe("shape outlines (ADR-0113)", () => {
  it.each(SHAPES)("%s fills its box, and holds its middle", (shape) => {
    const outline = shapeOutline(shape, 200, 100);
    const { x, y, w, h } = around(outline);
    expect(x).toBeGreaterThanOrEqual(-0.01);
    expect(y).toBeGreaterThanOrEqual(-0.01);
    expect(x + w).toBeLessThanOrEqual(200.01);
    expect(y + h).toBeLessThanOrEqual(100.01);
    expect(w).toBeGreaterThan(180);
    expect(h).toBeGreaterThan(90);
    expect(insidePolygon(outline, { x: 100, y: 52 })).toBe(true);
  });

  it.each([
    ["ellipse", 5, 5], ["diamond", 20, 20], ["triangle", 20, 20], ["triangle", 180, 20], ["parallelogram", 5, 10], ["parallelogram", 195, 90],
    ["hexagon", 5, 10], ["hexagon", 195, 90], ["star", 60, 95], ["arrow", 20, 10], ["arrow", 190, 10], ["cylinder", 2, 2], ["round", 1, 1], ["cloud", 3, 3], ["document", 50, 99.5],
  ] as const)("%s leaves (%i, %i) out", (shape, x, y) => {
    expect(insidePolygon(shapeOutline(shape, 200, 100), { x, y })).toBe(false);
    expect(insidePolygon(shapeOutline("rect", 200, 100), { x, y })).toBe(true);
  });

  it("draws the lid of a cylinder only", () => {
    const [lid] = shapeDetails("cylinder", 80, 40);
    expect(around(lid!)).toMatchObject({ x: expect.closeTo(0) as number, y: expect.closeTo(5) as number, w: expect.closeTo(80) as number, h: expect.closeTo(5) as number });
    expect(shapeDetails("rect", 80, 40)).toEqual([]);
  });

  it("never rounds a corner past the middle", () => {
    expect(around(roundedRect(10, 40, 99))).toMatchObject({ w: 10, h: 40 });
  });

  it("cuts a line into dashes that carry over a corner", () => {
    const corner = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 10 }];
    expect(dashes(corner, false, 4, 2)).toEqual([
      [{ x: 0, y: 0 }, { x: 4, y: 0 }], [{ x: 5, y: 1 }, { x: 5, y: 5 }], [{ x: 5, y: 7 }, { x: 5, y: 10 }],
    ]);
    const square = shapeOutline("rect", 10, 10);
    const drawn = dashes(square, true, 5, 5).reduce((sum, [a, b]) => sum + Math.hypot(b.x - a.x, b.y - a.y), 0);
    expect(drawn).toBeCloseTo(20);
    expect(dashes([], true, 4, 2)).toEqual([]);
  });
});

describe("presses find items by their shape", () => {
  const items = (): BoardItem[] => {
    const doc = new Y.Doc();
    addItem(doc, { kind: "note", id: "note", x: 0, y: 0, w: 100, h: 100 });
    addItem(doc, { kind: "shape", id: "diamond", shape: "diamond", x: 50, y: 50, w: 100, h: 100 });
    return listItems(doc);
  };

  it("sees through the corner of a diamond to the note under it", () => {
    expect(itemAt(items(), { x: 100, y: 95 })?.id).toBe("diamond");
    expect(itemAt(items(), { x: 55, y: 55 })?.id).toBe("note");
    expect(itemAt(items(), { x: 140, y: 60 })).toBeUndefined();
  });

  it("widens an item by the reach", () => {
    const [note] = items();
    expect(hitItem(note!, { x: 103, y: 50 }, 4)).toBe(true);
    expect(hitItem(note!, { x: 105, y: 50 }, 4)).toBe(false);
  });

  it("lists what a box touches", () => {
    expect(itemsIn(items(), { x: 120, y: 120, w: 5, h: 5 }).map((item) => item.id)).toEqual(["diamond"]);
    expect(itemsIn(items(), { x: 60, y: 60, w: 1, h: 1 })).toHaveLength(2);
  });
});
