import { describe, expect, it } from "vitest";
import {
  alignBoxes, boxOf, centreOf, holds, insidePolygon, overlaps, resizeBox, scaleBox, segmentDistance, snapBox, spreadBoxes, tidyBoxes, unionOf, type Box, type Handle,
} from "./geometry.ts";

const box = (x: number, y: number, w = 10, h = 10): Box => ({ x, y, w, h });
const named = (id: string, x: number, y: number, w = 10, h = 10) => ({ id, ...box(x, y, w, h) });
const unit = box(0, 0, 100, 50);

describe("boxes (ADR-0113)", () => {
  it("makes a box from any two corners, and finds its middle", () => {
    expect(boxOf({ x: 5, y: 9 }, { x: 1, y: 12 })).toEqual(box(1, 9, 4, 3));
    expect(centreOf(box(10, 20, 4, 6))).toEqual({ x: 12, y: 23 });
  });

  it("finds the box around others, and none around nothing", () => {
    expect(unionOf([box(0, 5), box(-5, 20, 2, 30)])).toEqual(box(-5, 5, 15, 45));
    expect(unionOf([])).toBeNull();
  });

  it("tells touch from apart, and inside from across", () => {
    for (const other of [box(10, 0), box(0, 10), box(-10, 0), box(0, -10)]) expect(overlaps(box(0, 0), other)).toBe(true);
    for (const other of [box(11, 0), box(0, 11), box(-11, 0), box(0, -11)]) expect(overlaps(box(0, 0), other)).toBe(false);
    expect(holds(unit, box(0, 0, 100, 50))).toBe(true);
    for (const inner of [box(-1, 0), box(0, -1), box(91, 0), box(0, 41)]) expect(holds(unit, inner)).toBe(false);
  });

  it.each<[Handle, Box]>([
    ["nw", box(10, 5, 90, 45)], ["n", box(0, 5, 100, 45)], ["ne", box(0, 5, 110, 45)], ["e", box(0, 0, 110, 50)],
    ["se", box(0, 0, 110, 55)], ["s", box(0, 0, 100, 55)], ["sw", box(10, 0, 90, 55)], ["w", box(10, 0, 90, 50)],
  ])("resizes from %s and keeps the far side", (handle, result) => {
    expect(resizeBox(unit, handle, 10, 5, 8)).toEqual(result);
  });

  it("stops at the smallest side, and keeps the ratio on a corner only", () => {
    expect(resizeBox(unit, "nw", 500, 500, 8)).toEqual(box(92, 42, 8, 8));
    expect(resizeBox(unit, "se", 100, 0, 8, true)).toEqual(box(0, 0, 200, 100));
    expect(resizeBox(unit, "nw", 0, -50, 8, true)).toEqual(box(-100, -50, 200, 100));
    expect(resizeBox(unit, "e", 100, 0, 8, true)).toEqual(box(0, 0, 200, 50));
    expect(resizeBox(unit, "s", 0, 50, 8, true)).toEqual(box(0, 0, 100, 100));
  });

  it("scales a box inside another", () => {
    expect(scaleBox(box(20, 30, 10, 10), box(10, 10, 20, 40), box(0, 0, 40, 40))).toEqual(box(20, 20, 20, 10));
  });

  it.each([
    ["left", { x: 0 }, { x: 0 }], ["centre", { x: 20 }, { x: 0 }], ["right", { x: 40 }, { x: 0 }],
    ["top", { y: 0 }, { y: 0 }], ["middle", { y: 5 }, { y: 0 }], ["bottom", { y: 10 }, { y: 0 }],
  ] as const)("aligns %s", (edge, a, b) => {
    // `b` spans the whole width and height, so only `a` has room to move.
    const moves = alignBoxes([named("a", 3, 4, 10, 40), named("b", 0, 0, 50, 50)], edge);
    expect([moves.get("a"), moves.get("b")]).toEqual([a, b]);
    expect(alignBoxes([], edge).size).toBe(0);
  });

  it("spreads boxes with equal gaps, whatever order they come in", () => {
    const across = spreadBoxes([named("c", 90, 0), named("a", 0, 0), named("b", 15, 0, 20)], "x");
    expect([...across]).toEqual([["a", { x: 0 }], ["b", { x: 40 }], ["c", { x: 90 }]]);
    const down = spreadBoxes([named("a", 0, 0), named("b", 0, 50), named("c", 0, 60)], "y");
    expect(down.get("b")).toEqual({ y: 30 });
    expect(spreadBoxes([named("a", 0, 0), named("b", 9, 0)], "x").size).toBe(0);
  });

  it("tidies boxes into a grid in reading order", () => {
    const moves = tidyBoxes([named("d", 40, 38), named("a", 2, 3), named("b", 41, 0), named("c", 0, 40)], 5);
    expect([...moves]).toEqual([["a", { x: 0, y: 0 }], ["b", { x: 15, y: 0 }], ["c", { x: 0, y: 15 }], ["d", { x: 15, y: 15 }]]);
    const row = tidyBoxes([named("a", 0, 0), named("b", 100, 1), named("c", 200, 0)], 5);
    expect([...row.values()]).toEqual([{ x: 0, y: 0 }, { x: 15, y: 0 }, { x: 30, y: 0 }]);
    expect(tidyBoxes([]).size).toBe(0);
  });
});

describe("snapping (ADR-0113)", () => {
  it("lines up the nearest edge or middle, and draws the line across both boxes", () => {
    expect(snapBox(box(1, 100), [box(0, 0)], 5)).toEqual({ dx: -1, dy: 0, lines: [{ axis: "x", at: 0, from: 0, to: 110 }] });
    expect(snapBox(box(100, 12, 10, 20), [box(0, 0)], 5)).toEqual({ dx: 0, dy: -2, lines: [{ axis: "y", at: 10, from: 0, to: 110 }] });
    expect(snapBox(box(1, 2, 8, 8), [box(0, 0)], 5).lines).toHaveLength(2);
  });

  it("leaves a box alone past the reach", () => {
    expect(snapBox(box(16, 100), [box(0, 0)], 5)).toEqual({ dx: 0, dy: 0, lines: [] });
    expect(snapBox(box(15, 100), [box(0, 0)], 5).dx).toBe(-5);
    expect(snapBox(box(0, 0), [], 5)).toEqual({ dx: 0, dy: 0, lines: [] });
  });

  it("prefers the nearer of two boxes", () => {
    expect(snapBox(box(4, 100), [box(0, 0), box(5, 0)], 5).dx).toBe(1);
  });
});

describe("points", () => {
  it("knows inside from outside a polygon", () => {
    const triangle = [{ x: 5, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    expect(insidePolygon(triangle, { x: 5, y: 5 })).toBe(true);
    for (const at of [{ x: 1, y: 2 }, { x: 9, y: 2 }, { x: 5, y: 11 }, { x: 5, y: -1 }]) expect(insidePolygon(triangle, at)).toBe(false);
  });

  it("measures the distance to a line, its ends, and a line with no length", () => {
    const [a, b] = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    expect(segmentDistance({ x: 5, y: 3 }, a, b)).toBe(3);
    expect(segmentDistance({ x: 13, y: 4 }, a, b)).toBe(5);
    expect(segmentDistance({ x: -3, y: 4 }, a, b)).toBe(5);
    expect(segmentDistance({ x: 3, y: 4 }, a, a)).toBe(5);
  });
});
