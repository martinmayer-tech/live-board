import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { SHAPES, addItem, anchorOf, listItems, type BoardItem, type ConnectorItem, type Side } from "board-model";
import { connectorDrawing, headParts, headSize, labelBox, roundCorners } from "./connector-line.ts";
import { segmentDistance, segmentMeets } from "./geometry.ts";
import { hitItem, isBox, itemsIn } from "./item-shape.ts";
import { shapeOutline } from "./shape-path.ts";

/** A straight connector from (0, 0) to (100, 0), unless told otherwise. */
function line(extra: object = {}): ConnectorItem {
  const doc = new Y.Doc();
  addItem(doc, { kind: "connector", id: "c", fromX: 0, fromY: 0, toX: 100, toY: 0, route: "straight", ...extra });
  return listItems(doc)[0] as ConnectorItem;
}

describe("anchors and outlines agree (ADR-0114)", () => {
  it.each(SHAPES)("each anchor of %s lies on its outline", (shape) => {
    const outline = shapeOutline(shape, 200, 100);
    for (const side of ["top", "right", "bottom", "left"] as Side[]) {
      const at = anchorOf({ x: 0, y: 0, w: 200, h: 100, shape }, side);
      const nearest = Math.min(...outline.map((point, i) => segmentDistance(at, point, outline[(i + 1) % outline.length]!)));
      expect(nearest).toBeLessThan(0.6);
    }
  });
});

describe("connector drawing (ADR-0114)", () => {
  const [tip, before] = [{ x: 100, y: 0 }, { x: 0, y: 0 }];
  const near = (points: [number, number][]) => points.map(([x, y]) => ({ x: expect.closeTo(x) as number, y: expect.closeTo(y) as number }));

  it.each([
    ["arrow", false, [[90, 5], [100, 0], [90, -5]]], ["triangle", true, [[100, 0], [90, 5], [90, -5]]], ["bar", false, [[95, 5], [95, -5]]],
    ["many", false, [[100, 5], [90, 0], [100, -5]]], ["diamond", true, [[100, 0], [95, 3.5], [90, 0], [95, -3.5]]],
  ] as const)("draws a head: %s", (head, closed, points) => {
    expect(headParts(head, tip, before, 10)).toEqual([{ closed, points: near(points as unknown as [number, number][]) }]);
  });

  it("draws a dot inside the tip, and nothing for none", () => {
    const [dot] = headParts("circle", tip, before, 10);
    expect(dot).toMatchObject({ closed: true });
    for (const { x, y } of dot!.points) expect(Math.hypot(x - 95, y)).toBeCloseTo(5);
    expect(headParts("none", tip, before, 10)).toEqual([]);
  });

  it("stops a line inside a filled head only", () => {
    expect(headSize(2)).toBe(12);
    expect(connectorDrawing(line()).line).toEqual([before, tip]);
    expect(connectorDrawing(line({ startHead: "circle", endHead: "triangle" })).line).toEqual([{ x: 6, y: 0 }, { x: 94, y: 0 }]);
    expect(connectorDrawing(line({ toX: 8, endHead: "diamond" })).line.at(-1)).toEqual({ x: 4, y: 0 });
    expect(connectorDrawing(line({ startHead: "bar", endHead: "many" })).heads).toHaveLength(2);
  });

  it("rounds corners and keeps both ends", () => {
    const corner = roundCorners([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }]);
    expect([corner[0], corner[1], corner[3], corner[5], corner.at(-1)]).toEqual([{ x: 0, y: 0 }, { x: 42, y: 0 }, { x: 48, y: 2 }, { x: 50, y: 8 }, { x: 50, y: 50 }]);
    expect(roundCorners([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 50 }])[1]).toEqual({ x: 3, y: 0 });
    expect(connectorDrawing(line({ route: "elbow", toY: 60 })).line.length).toBeGreaterThan(6);
  });

  it("holds the label around the middle", () => {
    expect(labelBox(line())).toEqual({ x: -30, y: -14, w: 160, h: 28 });
  });
});

describe("presses find connectors", () => {
  it("takes a press near the line, wider for a thick one", () => {
    expect(hitItem(line(), { x: 50, y: 5 }, 4)).toBe(true);
    expect(hitItem(line(), { x: 50, y: 6 }, 4)).toBe(false);
    expect(hitItem(line({ strokeWidth: 8 }), { x: 50, y: 6 }, 4)).toBe(true);
    expect(hitItem(line(), { x: 106, y: 0 }, 4)).toBe(false);
  });

  it("takes a press on the label", () => {
    const named = line({ text: "yes" });
    expect([[60, 13], [63, 0], [50, 15]].map(([x, y]) => hitItem(named, { x: x!, y: y! }))).toEqual([true, true, false]);
    expect(hitItem(line(), { x: 60, y: 13 })).toBe(false);
  });

  it("selects by box only what the line itself crosses", () => {
    const slope: BoardItem = line({ toY: 100 });
    expect(isBox(slope)).toBe(false);
    expect(itemsIn([slope], { x: 40, y: 40, w: 20, h: 20 })).toHaveLength(1);
    expect(itemsIn([slope], { x: 70, y: 5, w: 20, h: 20 })).toHaveLength(0);
  });

  it("clips a segment against a box", () => {
    const box = { x: 10, y: 10, w: 10, h: 10 };
    const meets = (x1: number, y1: number, x2: number, y2: number) => segmentMeets({ x: x1, y: y1 }, { x: x2, y: y2 }, box);
    expect([meets(0, 15, 30, 15), meets(15, 0, 15, 30), meets(12, 12, 13, 13), meets(30, 30, 0, 0), meets(20, 0, 20, 10)]).toEqual([true, true, true, true, true]);
    expect([meets(0, 15, 9, 15), meets(15, 21, 15, 30), meets(0, 9, 30, 9), meets(21, 0, 21, 30), meets(0, 15, 15, 40)]).toEqual([false, false, false, false, false]);
  });
});
