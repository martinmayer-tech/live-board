import { describe, expect, it } from "vitest";
import { routeOf, type Placed, type Route } from "../src/diagram-routes.ts";

const box = (x: number, y: number, shape: Placed["shape"] = "rect"): Placed => ({ x, y, w: 100, h: 60, shape });
const down = ["bottom", "top"] as const;
const sides = ({ startSide, endSide }: Route) => [startSide, endSide];

describe("req-002-diagram-routes: a link finds a clear way", () => {
  it("AC-2: follows the direction while that way is clear, even where another is shorter", () => {
    const [a, b] = [box(0, 0), box(160, 100)];
    expect(sides(routeOf(a, b, down, [a, b], []))).toEqual(["bottom", "top"]);
    expect(routeOf(a, b, down, [a, b], []).steps).toEqual([[{ x: 50, y: 60 }, { x: 50, y: 80 }], [{ x: 50, y: 80 }, { x: 210, y: 80 }], [{ x: 210, y: 80 }, { x: 210, y: 100 }]]);
  });

  it("AC-2: goes around a box in its way, and past one that it only touches", () => {
    const [a, b] = [box(0, 0), box(0, 400)];
    expect(sides(routeOf(a, b, down, [a, b, box(0, 200)], []))).not.toEqual(["bottom", "top"]);
    for (const beside of [box(50, 200), box(-50, 200), box(48, 200), box(-48, 200)]) expect(sides(routeOf(a, b, down, [a, b, beside], []))).toEqual(["bottom", "top"]);
    for (const over of [box(47, 200), box(-47, 200)]) expect(sides(routeOf(a, b, down, [a, b, over], []))).not.toEqual(["bottom", "top"]);
    const [c, d] = [box(0, 0), box(400, 0)];
    for (const [y, clear] of [[30, true], [28, true], [27, false], [-30, true], [-28, true], [-27, false]] as const) {
      expect([y, sides(routeOf(c, d, ["right", "left"], [c, d, box(200, y)], [])).join() === "right,left"]).toEqual([y, clear]);
    }
  });

  it("AC-2: stays off a link the other way, and shares the way of a link from or to the same side", () => {
    const [a, b, c] = [box(0, 0), box(0, 200), box(300, 200)];
    const boxes = [a, b, c];
    const first = routeOf(a, b, down, boxes, []);
    expect(sides(routeOf(a, b, down, boxes, [first]))).toEqual(["bottom", "top"]);
    expect(sides(routeOf(a, c, down, boxes, [first]))).toEqual(["bottom", "top"]);
    expect(sides(routeOf(c, b, ["top", "top"], boxes, [first]))).toEqual(["top", "top"]);
    const back = routeOf(b, a, ["top", "bottom"], boxes, [first]);
    expect(sides(back)).not.toEqual(["top", "bottom"]);
    // A line that only crosses, or runs some pixels beside, costs nothing.
    const wide = routeOf(box(-300, 100), box(300, 100), ["right", "left"], [], []);
    expect(sides(routeOf(a, b, down, boxes, [wide]))).toEqual(["bottom", "top"]);
    for (const [x, free] of [[3, true], [-3, true], [2, false], [-2, false]] as const) {
      const beside = routeOf(box(x, 0), box(x, 200), down, [], []);
      expect([x, sides(routeOf(a, b, down, boxes, [beside])).join() === "bottom,top"]).toEqual([x, free]);
    }
    const after = routeOf(box(0, 200), box(0, 400), down, [], []);
    expect(sides(routeOf(a, b, down, boxes, [after]))).toEqual(["bottom", "top"]);
  });

  it("AC-2: a link to its own box leaves by one side and enters by another", () => {
    const a = box(0, 0);
    const loop = routeOf(a, a, down, [a], []);
    expect(loop.startSide).not.toBe(loop.endSide);
    expect(loop.steps.length).toBeGreaterThan(2);
  });

  it("AC-2: a slanted box doesn't count as in the way of its own link", () => {
    const [a, b] = [box(0, 0, "parallelogram"), box(300, 0, "parallelogram")];
    expect(sides(routeOf(a, b, ["right", "left"], [a, b], []))).toEqual(["right", "left"]);
  });
});
