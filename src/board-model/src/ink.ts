import type { Point, Rect } from "./connect.ts";
import { MAX_ELEMENT_SIZE, MAX_INK_POINTS, type ElementOf } from "./elements.ts";

/** A stroke keeps its points as whole shares of its box, so a resize writes four numbers (ADR-0116). */
const SCALE = 10_000;

/** The box and the points of a stroke, as an `ink` element stores them. It thins a line with too many points. */
export function encodeInk(line: readonly Point[]): Rect & { points: string } {
  const step = Math.ceil(line.length / (MAX_INK_POINTS - 1));
  const kept = line.filter((_, i) => i % step === 0 || i === line.length - 1);
  const [xs, ys] = [kept.map(({ x }) => x), kept.map(({ y }) => y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const size = (values: number[], from: number) => Math.min(MAX_ELEMENT_SIZE, Math.max(1, Math.max(...values) - from));
  const [w, h] = [size(xs, x), size(ys, y)];
  const share = (value: number, of: number) => Math.min(SCALE, Math.round((value / of) * SCALE));
  return { x, y, w, h, points: kept.map((point) => `${share(point.x - x, w)},${share(point.y - y, h)}`).join(" ") };
}

/** The points of a stroke in world units. */
export function inkLine(ink: Pick<ElementOf<"ink">, "x" | "y" | "w" | "h" | "points">): Point[] {
  return ink.points.split(" ").map((pair) => {
    const [px, py] = pair.split(",").map(Number) as [number, number];
    return { x: ink.x + (px / SCALE) * ink.w, y: ink.y + (py / SCALE) * ink.h };
  });
}
