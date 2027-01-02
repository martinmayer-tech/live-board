import { bendsOf, connectorPoints, middleOf, type ConnectorItem, type LineHead, type Point } from "board-model";
import type { Box } from "./geometry.ts";

/** How a connector looks: rounded corners, heads, and the place of its label (ADR-0114). */
const CORNER = 8;
const CORNER_STEPS = 4;
export const LABEL_WIDTH = 160;

/** One drawn part of a head. A closed part is filled, with the ground of the board if it is hollow. */
export interface HeadPart {
  points: Point[];
  closed: boolean;
  hollow?: boolean;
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
    case "hollowTriangle": return [{ points: [tip, at(size * 1.3, half * 1.2), at(size * 1.3, -half * 1.2)], closed: true, hollow: true }];
    case "hollowDiamond": return [{ points: [tip, at(size * 0.7, half * 0.8), at(size * 1.4, 0), at(size * 0.7, -half * 0.8)], closed: true, hollow: true }];
    case "circle": {
      const dot = Array.from({ length: 16 }, (_, i) => at(half + half * Math.cos((i * Math.PI) / 8), half * Math.sin((i * Math.PI) / 8)));
      return [{ points: dot, closed: true }];
    }
    case "bar": return [{ points: [at(half, half), at(half, -half)], closed: false }];
    case "many": return [{ points: [at(0, half), at(size, 0), at(0, -half)], closed: false }];
  }
}

const HOP = 7;
const HOP_STEPS = 10;
/** How far a rounded corner may take the line off a crossing. */
const HOP_REACH = 4;

/** Puts a small arch over each place where a line jumps over another one (ADR-0151). */
export function hopOver(line: readonly Point[], hops: readonly Point[]): Point[] {
  if (hops.length === 0) return [...line];
  const starts = [0];
  for (let i = 1; i < line.length; i++) starts.push((starts[i - 1] as number) + Math.hypot((line[i] as Point).x - (line[i - 1] as Point).x, (line[i] as Point).y - (line[i - 1] as Point).y));
  const total = starts.at(-1) as number;
  /** The place on the line next to a crossing, as its way from the start. */
  const wayTo = (hop: Point): number => {
    let [best, gap] = [-1, HOP_REACH];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1] as Point, line[i] as Point];
      const length = (starts[i] as number) - (starts[i - 1] as number);
      if (length === 0) continue;
      const along = Math.max(0, Math.min(length, ((hop.x - a.x) * (b.x - a.x) + (hop.y - a.y) * (b.y - a.y)) / length));
      const far = Math.hypot(a.x + ((b.x - a.x) * along) / length - hop.x, a.y + ((b.y - a.y) * along) / length - hop.y);
      if (far < gap) [best, gap] = [(starts[i - 1] as number) + along, far];
    }
    return best;
  };
  const pointAt = (way: number): Point => {
    const i = Math.max(1, starts.findIndex((start) => start >= way));
    const [a, b] = [line[i - 1] as Point, line[i] as Point];
    return towards(a, b, way - (starts[i - 1] as number));
  };
  const drawn: Point[] = [line[0] as Point];
  let [from, next] = [0, 1];
  for (const way of hops.map(wayTo).sort((a, b) => a - b)) {
    // Two arches never run into each other, and none stands on an end.
    if (way - HOP < from || way + HOP > total) continue;
    while (next < line.length && (starts[next] as number) <= way - HOP) drawn.push(line[next++] as Point);
    while (next < line.length && (starts[next] as number) < way + HOP) next++;
    const [a, b] = [pointAt(way - HOP), pointAt(way + HOP)];
    const [cx, cy, rx, ry] = [(a.x + b.x) / 2, (a.y + b.y) / 2, (b.x - a.x) / 2, (b.y - a.y) / 2];
    // The arch goes up, or to the right of a line that runs up or down.
    const side = rx < -0.01 || (Math.abs(rx) <= 0.01 && ry < 0) ? -1 : 1;
    for (let step = 0; step <= HOP_STEPS; step++) {
      const angle = Math.PI * (step / HOP_STEPS);
      const [along, aside] = [-Math.cos(angle), Math.sin(angle) * side];
      drawn.push({ x: cx + rx * along + ry * aside, y: cy + ry * along - rx * aside });
    }
    from = way + HOP;
  }
  return [...drawn, ...line.slice(next)];
}

/** Everything that a connector draws, in world units. */
export function connectorDrawing(item: ConnectorItem): { line: Point[]; heads: HeadPart[] } {
  const points = connectorPoints(item);
  const line = hopOver(item.route === "elbow" ? roundCorners(points) : points, bendsOf(item.hops));
  const size = headSize(item.strokeWidth);
  const [start, end] = [line[0] as Point, line.at(-1) as Point];
  const [second, last] = [line[1] ?? end, line.at(-2) ?? start];
  const heads = [...headParts(item.startHead, start, second, size), ...headParts(item.endHead, end, last, size)];
  // The line stops inside a filled head, so a thick line never shows past the tip.
  const filled = (head: LineHead) => head !== "none" && head !== "arrow" && head !== "bar" && head !== "many";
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
