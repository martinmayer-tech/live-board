import { connectorPoints, middleOf, type ConnectorItem, type LineHead, type Point } from "board-model";
import type { Box } from "./geometry.ts";

/** How a connector looks: rounded corners, heads, and the place of its label (ADR-0114). */
const CORNER = 8;
const CORNER_STEPS = 4;
export const LABEL_WIDTH = 160;

/** One drawn part of a head. A closed part is filled. */
export interface HeadPart {
  points: Point[];
  closed: boolean;
}

const towards = (from: Point, to: Point, by: number): Point => {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return length === 0 ? { ...from } : { x: from.x + ((to.x - from.x) * by) / length, y: from.y + ((to.y - from.y) * by) / length };
};

/** Rounds each inner corner of a line. */
export function roundCorners(points: readonly Point[], radius = CORNER): Point[] {
  return points.flatMap((corner, i) => {
    const [before, after] = [points[i - 1], points[i + 1]];
    if (!before || !after) return [corner];
    const reach = Math.min(radius, Math.hypot(corner.x - before.x, corner.y - before.y) / 2, Math.hypot(after.x - corner.x, after.y - corner.y) / 2);
    const [a, b] = [towards(corner, before, reach), towards(corner, after, reach)];
    return Array.from({ length: CORNER_STEPS + 1 }, (_, step) => {
      const t = step / CORNER_STEPS;
      const u = 1 - t;
      return { x: u * u * a.x + 2 * u * t * corner.x + t * t * b.x, y: u * u * a.y + 2 * u * t * corner.y + t * t * b.y };
    });
  });
}

export const headSize = (strokeWidth: number): number => 6 + strokeWidth * 3;

/** The parts of a head whose tip is at `tip`, on a line that comes from `before`. */
export function headParts(head: LineHead, tip: Point, before: Point, size: number): HeadPart[] {
  const length = Math.hypot(tip.x - before.x, tip.y - before.y) || 1;
  const [ux, uy] = [(tip.x - before.x) / length, (tip.y - before.y) / length];
  /** A point `back` along the line from the tip, and `aside` from it. */
  const at = (back: number, aside: number): Point => ({ x: tip.x - ux * back - uy * aside, y: tip.y - uy * back + ux * aside });
  const half = size / 2;
  switch (head) {
    case "none": return [];
    case "arrow": return [{ points: [at(size, half), tip, at(size, -half)], closed: false }];
    case "triangle": return [{ points: [tip, at(size, half), at(size, -half)], closed: true }];
    case "diamond": return [{ points: [tip, at(half, half * 0.7), at(size, 0), at(half, -half * 0.7)], closed: true }];
    case "circle": {
      const dot = Array.from({ length: 16 }, (_, i) => at(half + half * Math.cos((i * Math.PI) / 8), half * Math.sin((i * Math.PI) / 8)));
      return [{ points: dot, closed: true }];
    }
    case "bar": return [{ points: [at(half, half), at(half, -half)], closed: false }];
    case "many": return [{ points: [at(0, half), at(size, 0), at(0, -half)], closed: false }];
  }
}

/** Everything that a connector draws, in world units. */
export function connectorDrawing(item: ConnectorItem): { line: Point[]; heads: HeadPart[] } {
  const points = connectorPoints(item);
  const line = item.route === "elbow" ? roundCorners(points) : points;
  const size = headSize(item.strokeWidth);
  const [start, end] = [line[0] as Point, line.at(-1) as Point];
  const [second, last] = [line[1] ?? end, line.at(-2) ?? start];
  const heads = [...headParts(item.startHead, start, second, size), ...headParts(item.endHead, end, last, size)];
  // The line stops inside a filled head, so a thick line never shows past the tip.
  const filled = (head: LineHead) => head === "triangle" || head === "diamond" || head === "circle";
  const shorten = (tip: Point, next: Point) => towards(tip, next, Math.min(size / 2, Math.hypot(next.x - tip.x, next.y - tip.y) / 2));
  const drawn = [...line];
  if (filled(item.startHead)) drawn[0] = shorten(start, second);
  if (filled(item.endHead)) drawn[drawn.length - 1] = shorten(end, last);
  return { line: drawn, heads };
}

/** The box that holds the label, around the middle of the line. */
export function labelBox(item: ConnectorItem): Box {
  const middle = middleOf(connectorPoints(item));
  const h = item.fontSize * 2;
  return { x: middle.x - LABEL_WIDTH / 2, y: middle.y - h / 2, w: LABEL_WIDTH, h };
}
