import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { MAX_ELEMENT_SIZE, STAMPS, isEmoji, addItem, encodeInk, inkLine, listItems, updateItems, type ElementOf, type Point } from "../src/index.ts";

const roundTrip = (line: Point[]) => {
  const doc = new Y.Doc();
  addItem(doc, { kind: "ink", ...encodeInk(line) });
  const ink = listItems(doc)[0] as ElementOf<"ink">;
  return { doc, ink, line: inkLine(ink) };
};

describe("strokes by hand (ADR-0116)", () => {
  it("comes back at the same place, to a ten thousandth of its box", () => {
    const { ink, line } = roundTrip([{ x: 10, y: 50 }, { x: 110, y: 20 }, { x: 60, y: 35 }]);
    expect(ink).toMatchObject({ x: 10, y: 20, w: 100, h: 30, points: "0,10000 10000,0 5000,5000", stroke: "#1f2328", strokeWidth: 4, highlight: false });
    expect(line).toEqual([{ x: 10, y: 50 }, { x: 110, y: 20 }, { x: 60, y: 35 }]);
  });

  it("scales with its box", () => {
    const { doc, ink } = roundTrip([{ x: 0, y: 0 }, { x: 10, y: 10 }]);
    updateItems(doc, new Map([[ink.id, { x: 5, w: 20, h: 40 }]]));
    expect(inkLine(listItems(doc)[0] as ElementOf<"ink">)).toEqual([{ x: 5, y: 0 }, { x: 25, y: 40 }]);
  });

  it("holds a dot and a level line", () => {
    expect(encodeInk([{ x: 7, y: 8 }])).toEqual({ x: 7, y: 8, w: 1, h: 1, points: "0,0" });
    expect(roundTrip([{ x: 0, y: 5 }, { x: 30, y: 5 }]).line).toEqual([{ x: 0, y: 5 }, { x: 30, y: 5 }]);
  });

  it("thins a long stroke, and keeps both ends", () => {
    const long = Array.from({ length: 9000 }, (_, i) => ({ x: i, y: i % 7 }));
    const { line } = roundTrip(long);
    expect(line.length).toBeGreaterThan(1500);
    expect(line.length).toBeLessThanOrEqual(2000);
    expect(line[0]).toEqual(long[0]);
    expect(line.at(-1)!.x).toBeCloseTo(8999);
    expect(encodeInk(long.slice(0, 1999)).points.split(" ")).toHaveLength(1999);
  });

  it("stays inside the size limit", () => {
    expect(encodeInk([{ x: 0, y: 0 }, { x: 50_000, y: 1 }])).toMatchObject({ w: MAX_ELEMENT_SIZE, points: "0,0 10000,10000" });
  });

  it.each(["", "1", "1,2 ", "a,b", "1,2  3,4", " 1,2", "1,2;3,4", "123456,1", "1,-2", `1,2${" 1,2".repeat(7000)}`])("refuses points like %.12s", (points) => {
    const doc = new Y.Doc();
    expect(() => addItem(doc, { kind: "ink", x: 0, y: 0, w: 1, h: 1, points })).toThrow("points is not valid");
  });
});

describe("stamps", () => {
  it("takes one emoji, and nothing else", () => {
    const doc = new Y.Doc();
    addItem(doc, { kind: "stamp", id: "s", x: 0, y: 0, w: 48, h: 48, stamp: "🚀" });
    expect(listItems(doc)[0]).toMatchObject({ kind: "stamp", stamp: "🚀" });
    for (const stamp of ["🐙", "👩🏽‍💻", "🇬🇧", "1️⃣"]) expect([stamp, isEmoji(stamp)]).toEqual([stamp, true]);
    for (const stamp of ["", "a", "1", "🐙🐙", "🐙 ", "\u{1f469}\u200d", 5, undefined]) expect([stamp, isEmoji(stamp)]).toEqual([stamp, false]);
    expect(() => addItem(doc, { kind: "stamp", x: 0, y: 0, w: 48, h: 48, stamp: "<b>" })).toThrow("stamp is not valid");
    expect(new Set(STAMPS).size).toBe(16);
  });
});
