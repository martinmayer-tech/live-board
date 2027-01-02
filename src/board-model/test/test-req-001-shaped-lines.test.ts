import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { MAX_BENDS, addFacts, bendsOf, connectorPoints, createElement, joinBends, listItems, moveDiagram, movePatch, pasteItems, stretchMiddles, updateItems, type ConnectorItem } from "../src/index.ts";
import { isBends, moveBends } from "../src/bends.ts";
import { crossingOf, withHops } from "../src/hops.ts";

const box = { w: 100, h: 60 };
function board(...lines: Record<string, unknown>[]) {
  const doc = new Y.Doc();
  createElement(doc, { id: "a", kind: "shape", x: 0, y: 0, ...box });
  createElement(doc, { id: "b", kind: "shape", x: 400, y: 300, ...box });
  lines.forEach((line, i) => createElement(doc, { id: `l${i}`, kind: "connector", z: i + 1, fromX: 0, fromY: 0, toX: 0, toY: 0, ...line }));
  const all = () => listItems(doc).filter((item): item is ConnectorItem => item.kind === "connector");
  return { doc, all, line: (i = 0) => all().find((item) => item.id === `l${i}`) as ConnectorItem };
}
const loose = (fromX: number, fromY: number, toX: number, toY: number, more = {}) => ({ fromX, fromY, toX, toY, route: "straight", ...more });

describe("req-001-shaped-lines: a person shapes a line", () => {
  it("AC-1: bends are pairs of whole numbers, up to a limit", () => {
    expect(["", "1,2", "-5,0 30,-40"].map(isBends)).toEqual([true, true, true]);
    expect([null, 3, " ", "1", "1,2,3", "1.5,2", "1,2  3,4", "1,2 ", " 1,2", "123456789,1", "a,b"].map(isBends)).toEqual(Array(11).fill(false));
    const many = Array.from({ length: MAX_BENDS }, () => "1,1").join(" ");
    expect([isBends(many), isBends(`${many} 1,1`)]).toEqual([true, false]);
    expect([bendsOf(""), bendsOf("1,-2 3,4")]).toEqual([[], [{ x: 1, y: -2 }, { x: 3, y: 4 }]]);
    expect([joinBends([{ x: -0.2, y: 1.6 }]), joinBends(Array.from({ length: 30 }, () => ({ x: 1, y: 1 }))), moveBends("1,2 3,4", 10, -1)]).toEqual(["0,2", many, "11,1 13,3"]);
  });

  it("AC-1: a straight line goes through each bend", () => {
    const { line } = board(loose(0, 0, 100, 0, { bends: "50,80 70,-20" }));
    expect(connectorPoints(line())).toEqual([{ x: 0, y: 0 }, { x: 50, y: 80 }, { x: 70, y: -20 }, { x: 100, y: 0 }]);
    // The box of the line holds its bends, so a page that leaves out what is off the screen keeps it.
    expect(line()).toMatchObject({ x: 0, y: -20, w: 100, h: 100 });
  });

  it("AC-1: a curved line passes each bend, and stays a curve", () => {
    const { line } = board(loose(0, 0, 200, 0, { route: "curved", bends: "100,90" }));
    const points = connectorPoints(line());
    expect(points.some(({ x, y }) => Math.hypot(x - 100, y - 90) < 1)).toBe(true);
    expect(points.length).toBeGreaterThan(8);
  });

  it("AC-1: a right-angled line reaches each bend with right angles alone", () => {
    for (const bends of ["200,150", "200,150 260,400", "-80,200", "50,500 -60,-70 300,20"]) {
      const { line } = board({ from: "a", to: "b", route: "elbow", bends });
      const points = connectorPoints(line());
      for (let i = 1; i < points.length; i++) {
        const [p, q] = [points[i - 1]!, points[i]!];
        expect([bends, Math.min(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) < 0.001]).toEqual([bends, true]);
      }
      for (const { x, y } of bendsOf(bends)) {
        const on = points.slice(1).some((q, i) => {
          const p = points[i]!;
          return x >= Math.min(p.x, q.x) - 0.5 && x <= Math.max(p.x, q.x) + 0.5 && y >= Math.min(p.y, q.y) - 0.5 && y <= Math.max(p.y, q.y) + 0.5;
        });
        expect([bends, x, y, on]).toEqual([bends, x, y, true]);
      }
    }
  });

  it("AC-1: each stretch between two stops has a middle to pull at", () => {
    const { line } = board(loose(0, 0, 100, 0, { bends: "50,0" }), loose(0, 0, 100, 0));
    expect(stretchMiddles(line())).toEqual([{ x: 25, y: 0 }, { x: 75, y: 0 }]);
    expect(stretchMiddles(line(1))).toEqual([{ x: 50, y: 0 }]);
  });

  it("AC-3: bends move with a loose line, a diagram, and a copy", () => {
    const { doc, line } = board(loose(0, 0, 100, 0, { bends: "50,80" }));
    updateItems(doc, new Map([["l0", movePatch(line(), 10, 5)]]));
    expect(line()).toMatchObject({ bends: "60,85", startX: 10, startY: 5 });
    const [copy] = pasteItems(doc, [line()], 100, 0);
    expect(listItems(doc).find((item) => item.id === copy)).toMatchObject({ bends: "160,85" });
    expect(moveDiagram([{ kind: "connector", bends: "1,1", fromX: 0, fromY: 0, toX: 5, toY: 5 }, { kind: "text", x: 1, y: 2 }], 10, 20)).toEqual([
      { kind: "connector", bends: "11,21", fromX: 10, fromY: 20, toX: 15, toY: 25 }, { kind: "text", x: 11, y: 22 },
    ]);
  });
});

describe("req-001-shaped-lines: a line jumps over others", () => {
  const cross = (first = {}, second = {}) => board(loose(0, 50, 100, 50, first), loose(50, 0, 50, 100, second));

  it("AC-2: pieces cross once at a corner, and never along the same way", () => {
    const p = (x: number, y: number) => ({ x, y });
    expect(crossingOf(p(0, 0), p(10, 0), p(5, -5), p(5, 5))).toEqual(p(5, 0));
    expect([crossingOf(p(0, 0), p(10, 0), p(0, 1), p(10, 1)), crossingOf(p(0, 0), p(4, 0), p(5, -5), p(5, 5)), crossingOf(p(0, 0), p(10, 0), p(5, 1), p(5, 9))]).toEqual([undefined, undefined, undefined]);
    expect([crossingOf(p(0, 0), p(5, 0), p(5, -5), p(5, 5)), crossingOf(p(5, 0), p(9, 0), p(5, -5), p(5, 5))]).toEqual([undefined, p(5, 0)]);
  });

  it("AC-2: a line jumps when asked, and the one in front jumps when both do", () => {
    expect(cross().all().map(({ hops }) => hops)).toEqual(["", ""]);
    expect(cross({ jumps: true }).all().map(({ hops }) => hops)).toEqual(["50,50", ""]);
    expect(cross({}, { jumps: true }).all().map(({ hops }) => hops)).toEqual(["", "50,50"]);
    expect(cross({ jumps: true }, { jumps: true }).all().map(({ hops }) => hops)).toEqual(["", "50,50"]);
  });

  it("AC-2: lines that meet at an object don't jump, and lines far apart don't either", () => {
    const { all } = board(loose(0, 50, 100, 50, { jumps: true }), loose(4, 0, 4, 100), loose(50, 50, 50, 200), loose(300, 0, 300, 100));
    expect(all()[0]?.hops).toBe("");
  });

  it("AC-2: a bent line doesn't jump where either of two lines ends", () => {
    const over = loose(0, 50, 100, 50, { jumps: true, bends: "50,90" });
    expect(board(over, loose(97, 0, 97, 100)).line().hops).toBe("");
    expect(board(loose(0, 50, 100, 50, { jumps: true }), loose(50, 200, 50, 48, { bends: "70,100" })).line().hops).toBe("");
    expect(board(over, loose(25, 0, 25, 100)).line().hops).toBe("25,70");
  });

  it("AC-2: a line whose jumps stay the same stays the same object, and loses them with its wish", () => {
    const lines = cross({ jumps: true }).all();
    expect(withHops(lines)[0]).toBe(lines[0]);
    expect(withHops([{ ...lines[0]!, jumps: false }, lines[1]!]).map(({ hops }) => hops)).toEqual(["", ""]);
    const many = board(loose(0, 50, 2000, 50, { jumps: true }), ...Array.from({ length: 30 }, (_, i) => loose(40 + i * 30, 0, 40 + i * 30, 100)));
    expect(bendsOf(many.line().hops)).toHaveLength(20);
  });

  it("AC-2: nobody stores the places of the jumps", () => {
    const doc = new Y.Doc();
    expect(() => addFacts(doc, [{ kind: "connector", fromX: 0, fromY: 0, toX: 9, toY: 9, hops: "1,1" }])).toThrow();
  });
});
