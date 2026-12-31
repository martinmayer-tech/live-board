import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  addItem, anchorOf, connectorPoints, deleteItems, itemsFromJson, itemsToJson, listItems, middleOf, movePatch, pasteItems, rebuildBoard, sideToward, updateItems,
  type ConnectorItem, type Point, type ShapeName, type Side,
} from "../src/index.ts";

const LOOSE = { kind: "connector", fromX: 0, fromY: 0, toX: 0, toY: 0 } as const;
const setUp = (extra: object = {}) => {
  const doc = new Y.Doc();
  addItem(doc, { kind: "shape", id: "a", x: 0, y: 0, w: 100, h: 60 });
  addItem(doc, { kind: "note", id: "b", x: 300, y: 0, w: 100, h: 60 });
  addItem(doc, { ...LOOSE, id: "c", from: "a", to: "b", ...extra });
  return doc;
};
const line = (doc: Y.Doc, id = "c") => listItems(doc).find((item) => item.id === id) as ConnectorItem;
const end = (x: number, y: number, side: Side) => ({ x, y, side });
const route = (start: Point & { side: Side }, to: Point & { side: Side }, kind: "elbow" | "straight" | "curved" = "elbow") =>
  connectorPoints({ route: kind, startX: start.x, startY: start.y, startSide: start.side, endX: to.x, endY: to.y, endSide: to.side }).map(({ x, y }) => [x, y]);

describe("connector ends (ADR-0114)", () => {
  it("joins the sides that look at each other, and follows a move", () => {
    const doc = setUp();
    expect(line(doc)).toMatchObject({ startX: 100, startY: 30, startSide: "right", endX: 300, endY: 30, endSide: "left", x: 100, y: 30, w: 200, h: 0 });
    updateItems(doc, new Map([["b", { x: 0, y: 200 }]]));
    expect(line(doc)).toMatchObject({ startX: 50, startY: 60, startSide: "bottom", endX: 50, endY: 200, endSide: "top" });
  });

  it("keeps a chosen side", () => {
    expect(line(setUp({ fromSide: "top", toSide: "bottom" }))).toMatchObject({ startY: 0, startSide: "top", endY: 60, endSide: "bottom" });
  });

  it("rests where it was when its object goes, and an undo joins it again", () => {
    const doc = setUp();
    const undo = new Y.UndoManager([doc.getMap("elements"), doc.getMap("notes")]);
    expect(deleteItems(doc, ["a", "b"])).toBe(2);
    expect(line(doc)).toMatchObject({ from: "", to: "", startX: 100, startY: 30, endX: 300, endY: 30 });
    undo.undo();
    expect(line(doc)).toMatchObject({ from: "a", to: "b" });
  });

  it("uses the last known place when a peer deletes the object without it", () => {
    const doc = setUp({ fromX: 7, fromY: 8, fromSide: "top" });
    doc.getMap("elements").delete("a");
    expect(line(doc)).toMatchObject({ from: "", startX: 7, startY: 8, startSide: "right" });
  });

  it("never joins another connector", () => {
    const doc = setUp();
    addItem(doc, { ...LOOSE, id: "d", from: "c", toX: 50 });
    expect(line(doc, "d")).toMatchObject({ from: "", startX: 0, endX: 50 });
  });

  it("picks a side across the wider gap", () => {
    const box = (x: number, y: number) => ({ x, y, w: 100, h: 20 });
    const from = box(0, 0);
    expect([box(200, 90), box(-200, 90), box(90, 50), box(90, -50)].map((to) => sideToward(from, to))).toEqual(["right", "left", "bottom", "top"]);
    // The sizes count: a tall object beside a wide one leaves its gap on one axis only.
    const wide = { x: 500, y: 400, w: 300, h: 40 };
    const tall = (x: number, y: number) => ({ x, y, w: 40, h: 300 });
    expect([tall(810, 450), tall(810, 480), tall(455, 80), tall(400, 90)].map((to) => sideToward(wide, to))).toEqual(["right", "bottom", "top", "left"]);
    expect([tall(810, 450), tall(810, 480), tall(455, 80), tall(400, 90)].map((to) => sideToward(to, wide))).toEqual(["left", "top", "bottom", "right"]);
    const square = { x: 5, y: 7, w: 10, h: 10 };
    expect(sideToward(square, square)).toBe("right");
    expect(sideToward({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 40, w: 10, h: 10 })).toBe("bottom");
  });

  it("meets a shape on its outline", () => {
    const box = { x: 10, y: 20, w: 100, h: 100 };
    expect(anchorOf({ ...box, shape: "triangle" }, "right")).toEqual({ x: 85, y: 70 });
    expect(anchorOf({ ...box, shape: "triangle" }, "top")).toEqual({ x: 60, y: 20 });
    expect(anchorOf({ ...box, shape: "arrow" }, "bottom")).toEqual({ x: 60, y: 95 });
    expect(anchorOf({ ...box, shape: "arrow" }, "top")).toEqual({ x: 60, y: 45 });
    expect(anchorOf(box, "left")).toEqual({ x: 10, y: 70 });
    const ends = (shape: ShapeName) => (["top", "right", "bottom", "left"] as const).map((side) => { const { x, y } = anchorOf({ ...box, shape }, side); return [x, y]; });
    expect(ends("rect")).toEqual([[60, 20], [110, 70], [60, 120], [10, 70]]);
    for (const shape of ["parallelogram", "document", "star", "cloud"] as const) expect(ends(shape)).not.toEqual(ends("rect"));
  });
});

describe("connector moves and copies", () => {
  it("moves loose ends only", () => {
    const doc = setUp({ to: "", toX: 5, toY: 6 });
    expect(movePatch(line(doc), 10, 20)).toEqual({ toX: 15, toY: 26 });
    expect(movePatch({ ...line(doc), from: "", fromX: 1, fromY: 2 }, 1, 1)).toMatchObject({ fromX: 2, fromY: 3 });
    expect(movePatch(listItems(doc)[0]!, 1, 2)).toEqual({ x: 1, y: 2 });
  });

  it("joins the copies, and lets go of what stays behind", () => {
    const doc = setUp();
    const [a, b, c] = pasteItems(doc, listItems(doc), 0, 500);
    expect(line(doc, c)).toMatchObject({ from: a, to: b, startY: 530, endY: 530 });
    const [alone] = pasteItems(doc, [line(doc)], 10, 100);
    expect(line(doc, alone)).toMatchObject({ from: "", to: "", startX: 110, startY: 130, endX: 310, endY: 130 });
  });

  it("travels as JSON and through a history reset", () => {
    const doc = setUp({ text: "yes", endHead: "many", route: "curved" });
    const items = listItems(doc);
    expect(itemsFromJson(itemsToJson(items))).toEqual(items);
    expect(listItems(rebuildBoard(doc))).toEqual(items);
  });
});

describe("connector routes", () => {
  it.each([
    ["a straight run", end(0, 0, "right"), end(100, 0, "left"), [[0, 0], [100, 0]]],
    ["a step between sides that face", end(0, 0, "right"), end(100, 50, "left"), [[0, 0], [50, 0], [50, 50], [100, 50]]],
    ["a step down", end(0, 0, "bottom"), end(50, 100, "top"), [[0, 0], [0, 50], [50, 50], [50, 100]]],
    ["a corner", end(0, 0, "right"), end(100, 100, "top"), [[0, 0], [100, 0], [100, 100]]],
    ["a small gap", end(0, 0, "right"), end(10, 50, "left"), [[0, 0], [5, 0], [5, 50], [10, 50]]],
    ["a way round behind", end(0, 0, "right"), end(-100, 100, "left"), [[0, 0], [20, 0], [20, 50], [-120, 50], [-120, 100], [-100, 100]]],
    ["a loop on one side", end(0, 0, "right"), end(0, 80, "right"), [[0, 0], [20, 0], [20, 80], [0, 80]]],
  ])("takes %s", (_, start, to, points) => {
    expect(route(start, to)).toEqual(points);
  });

  // Each case also runs mirrored, turned, and far from the origin.
  const TURN: Record<Side, Side> = { right: "bottom", bottom: "right", left: "top", top: "left" };
  const FLIP: Record<Side, Side> = { right: "left", left: "right", top: "top", bottom: "bottom" };
  const MOVES = [[1, 1], [-1, 1], [1, -1], [-1, -1]].flatMap(([sx, sy]) => [false, true].map((swap) => [sx!, sy!, swap] as const));
  it.each(MOVES)("draws alike when mirrored by %i and %i, with the axes swapped: %s", (sx, sy, swap) => {
    const flipY = (side: Side) => (sy < 0 ? TURN[FLIP[TURN[side]]] : side);
    const place = ([x, y]: readonly number[]): [number, number] => {
      const [px, py] = [x! * sx, y! * sy];
      return swap ? [700 + py, 300 + px] : [700 + px, 300 + py];
    };
    const at = (x: number, y: number, side: Side) => {
      const flipped = flipY(sx < 0 ? FLIP[side] : side);
      const [px, py] = place([x, y]);
      return end(px, py, swap ? TURN[flipped] : flipped);
    };
    const near = (points: readonly (readonly number[])[]) => points.map((point) => place(point).map((value) => expect.closeTo(value) as number));
    expect(route(at(0, 0, "right"), at(100, 50, "left"))).toEqual(near([[0, 0], [50, 0], [50, 50], [100, 50]]));
    expect(route(at(0, 0, "right"), at(100, 0, "left"))).toEqual(near([[0, 0], [100, 0]]));
    expect(route(at(0, 0, "right"), at(10, 50, "left"))).toEqual(near([[0, 0], [5, 0], [5, 50], [10, 50]]));
    expect(route(at(0, 0, "right"), at(100, 90, "top"))).toEqual(near([[0, 0], [100, 0], [100, 90]]));
    expect(route(at(0, 0, "right"), at(-100, 90, "left"))).toEqual(near([[0, 0], [20, 0], [20, 45], [-120, 45], [-120, 90], [-100, 90]]));
    expect(route(at(0, 0, "right"), at(30, 80, "right"))).toEqual(near([[0, 0], [50, 0], [50, 80], [30, 80]]));
    expect(route(at(0, 0, "right"), at(300, 90, "bottom"))).toEqual(near([[0, 0], [160, 0], [160, 110], [300, 110], [300, 90]]));
    const curve = route(at(0, 0, "right"), at(300, 100, "left"), "curved");
    // Two fifths of the distance is the pull at each end. A quarter of the way along, the curve is at these shares.
    const pull = 0.4 * Math.hypot(300, 100);
    expect(curve[6]).toEqual(near([[(27 * pull + 9 * (300 - pull) + 300) / 64, (9 * 100 + 100) / 64]])[0]);
    const line = middleOf([[0, 0], [10, 0], [10, 50]].map((point) => { const [x, y] = place(point); return { x, y }; }));
    expect([line.x, line.y]).toEqual(near([[10, 20]])[0]);
  });

  it("goes straight, or curves out of both sides", () => {
    expect(route(end(0, 0, "top"), end(30, 40, "left"), "straight")).toEqual([[0, 0], [30, 40]]);
    const curve = route(end(0, 0, "right"), end(100, 100, "left"), "curved");
    expect(curve).toHaveLength(25);
    expect([curve[0], curve.at(-1)]).toEqual([[0, 0], [100, 100]]);
    expect(curve[12]).toEqual([expect.closeTo(50), expect.closeTo(50)]);
    expect(curve[1]![1]).toBeLessThan(curve[1]![0]! / 5);
    expect(Math.max(...route(end(0, 0, "right"), end(0, 10, "right"), "curved").map(([x]) => x!))).toBeCloseTo(18);
  });

  it("finds the middle along the line", () => {
    expect(middleOf([{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 10 }])).toEqual({ x: 20, y: 0 });
    expect(middleOf([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 30, y: 10 }])).toEqual({ x: 10, y: 10 });
    expect(middleOf([{ x: 4, y: 5 }, { x: 4, y: 5 }])).toEqual({ x: 4, y: 5 });
  });
});
