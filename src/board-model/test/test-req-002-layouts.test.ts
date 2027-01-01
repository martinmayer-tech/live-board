import { describe, expect, it } from "vitest";
import { MAX_DIAGRAM_LINKS, MAX_DIAGRAM_NODES } from "../src/diagram.ts";
import { layOutBoxes, type Direction, type Joint } from "../src/index.ts";

const box = (w = 100, h = 40) => ({ shape: "rect" as const, w, h });
/** Links from words such as "a>b b>c". */
const joints = (words: string): Joint[] => words.split(" ").map((pair) => ({ from: pair[0] as string, to: pair[2] as string }));
const lay = (ids: string, links: string, direction: Direction = "down", size: Record<string, ReturnType<typeof box>> = {}) =>
  layOutBoxes(new Map([...ids].map((id) => [id, size[id] ?? box()])), joints(links), direction);
const places = ({ places }: ReturnType<typeof lay>) => Object.fromEntries([...places].map(([id, { x, y }]) => [id, [x, y]]));

describe("0000154 req-002-layouts: boxes in layers", () => {
  it.each([["down", "bottom", "top"], ["up", "top", "bottom"], ["right", "right", "left"], ["left", "left", "right"]] as const)(
    "AC-1: going %s, every link of a wide fan leaves and enters by the facing sides",
    (direction, startSide, endSide) => {
      const { routes } = lay("abcdefg", "a>b a>c a>d a>e a>f a>g", direction);
      expect(routes.map((route) => [route.startSide, route.endSide])).toEqual(Array(6).fill([startSide, endSide]));
    },
  );

  it("AC-1: a link that skips a layer keeps a place beside the box that it passes", () => {
    const laid = lay("abc", "a>b b>c a>c", "down", { b: box(60) });
    // The middle of b is at 30, and the middle of the link's place at 60 + 48 + 4. The ends stand between them, at 71.
    expect(places(laid)).toEqual({ a: [21, 0], b: [0, 124], c: [21, 248] });
    expect([laid.w, laid.h]).toEqual([121, 288]);
  });

  it("AC-1: boxes of any width stand a gap apart, and the whole starts at 0, 0", () => {
    const laid = lay("abcd", "a>b a>c a>d", "down", { b: box(200), c: box(20), d: box(80, 60) });
    const { a, b, c, d } = places(laid) as Record<string, [number, number]>;
    expect([b, c, d]).toEqual([[0, 134], [248, 134], [316, 124]]);
    // The middles of the three are at 100, 258, and 356.
    expect(a).toEqual([188, 0]);
    expect([laid.w, laid.h]).toEqual([396, 184]);
  });

  it("AC-1: a very large graph gets its places, and no routes", () => {
    const chain = (boxes: number, links: number) => {
      const ids = Array.from({ length: boxes }, (_, i) => `n${i}`);
      const pairs = Array.from({ length: links }, (_, i) => ({ from: `n${i % (boxes - 1)}`, to: `n${(i % (boxes - 1)) + 1}` }));
      const laid = layOutBoxes(new Map(ids.map((id) => [id, box()])), pairs, "down");
      return [laid.places.size, laid.routes.length];
    };
    expect(chain(MAX_DIAGRAM_NODES, 199)).toEqual([MAX_DIAGRAM_NODES, 199]);
    expect(chain(MAX_DIAGRAM_NODES + 1, 200)).toEqual([MAX_DIAGRAM_NODES + 1, 0]);
    expect(chain(3, MAX_DIAGRAM_LINKS)).toEqual([3, MAX_DIAGRAM_LINKS]);
    expect(chain(3, MAX_DIAGRAM_LINKS + 1)).toEqual([3, 0]);
  });
});
