import type { ElementOf } from "board-model";
import { inkLine, type Point } from "board-model";
import { segmentDistance } from "./geometry.ts";

export type InkItem = ElementOf<"ink">;
const CURVE_STEPS = 4;

/** Leaves out points that lie within `reach` of the line without them (Ramer, Douglas, and Peucker). */
export function simplifyLine(line: readonly Point[], reach: number): Point[] {
  const keep = new Set([0, line.length - 1]);
  const spans: [number, number][] = [[0, line.length - 1]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [from, to] = span;
    let [far, at] = [reach, -1];
    for (let i = from + 1; i < to; i++) {
      const away = segmentDistance(line[i] as Point, line[from] as Point, line[to] as Point);
      if (away > far) [far, at] = [away, i];
    }
    if (at < 0) continue;
    keep.add(at);
    spans.push([from, at], [at, to]);
  }
  return line.filter((_, i) => keep.has(i));
}

/** Rounds a stroke. It bends at each point, and passes through the middle of each segment. */
export function smoothLine(line: readonly Point[]): Point[] {
  if (line.length < 3) return [...line];
  const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const curves = line.slice(1, -1).flatMap((bend, i) => {
    const [a, b] = [middle(line[i] as Point, bend), middle(bend, line[i + 2] as Point)];
    return Array.from({ length: CURVE_STEPS + 1 }, (_, step) => {
      const t = step / CURVE_STEPS;
      const u = 1 - t;
      return { x: u * u * a.x + 2 * u * t * bend.x + t * t * b.x, y: u * u * a.y + 2 * u * t * bend.y + t * t * b.y };
    });
  });
  return [line[0] as Point, ...curves, line.at(-1) as Point];
}

const lines = new WeakMap<InkItem, Point[]>();

/** The drawn line of a stroke in world units. It remembers the answer, since each press asks again. */
export function drawnInk(item: InkItem): Point[] {
  const known = lines.get(item);
  if (known) return known;
  const line = smoothLine(inkLine(item));
  lines.set(item, line);
  return line;
}
