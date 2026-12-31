import type { Point } from "./camera.ts";

/** Pure rules for boxes on the board: bounds, resize, align, spread, and snap (ADR-0113). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Boxed = Box & { id: string };
export type Moves = Map<string, Partial<Box>>;

export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof HANDLES)[number];

export function boxOf(a: Point, b: Point): Box {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export function centreOf(box: Box): Point {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

export function unionOf(boxes: Iterable<Box>): Box | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, w, h } of boxes) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + w);
    bottom = Math.max(bottom, y + h);
  }
  return left === Infinity ? null : { x: left, y: top, w: right - left, h: bottom - top };
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

export function holds(outer: Box, inner: Box): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

/** The box after a handle moves by `dx` and `dy`. The far side stays, and no side goes under `min`. */
export function resizeBox(box: Box, handle: Handle, dx: number, dy: number, min: number, keepRatio = false): Box {
  const [west, north] = [handle.includes("w"), handle.includes("n")];
  const wide = west || handle.includes("e");
  const tall = north || handle.includes("s");
  let w = wide ? Math.max(min, box.w + (west ? -dx : dx)) : box.w;
  let h = tall ? Math.max(min, box.h + (north ? -dy : dy)) : box.h;
  if (keepRatio && wide && tall) {
    const scale = Math.max(w / box.w, h / box.h);
    [w, h] = [box.w * scale, box.h * scale];
  }
  return { x: west ? box.x + box.w - w : box.x, y: north ? box.y + box.h - h : box.y, w, h };
}

/** Where `inner` lands when the box around it goes from `from` to `to`. */
export function scaleBox(inner: Box, from: Box, to: Box): Box {
  const [sx, sy] = [to.w / from.w, to.h / from.h];
  return { x: to.x + (inner.x - from.x) * sx, y: to.y + (inner.y - from.y) * sy, w: inner.w * sx, h: inner.h * sy };
}

export type Edge = "left" | "centre" | "right" | "top" | "middle" | "bottom";

/** Lines boxes up on one edge or middle of the box around them all. */
export function alignBoxes(boxes: readonly Boxed[], edge: Edge): Moves {
  const all = unionOf(boxes);
  if (!all) return new Map();
  const place = (box: Box): Partial<Box> => {
    if (edge === "left") return { x: all.x };
    if (edge === "centre") return { x: all.x + (all.w - box.w) / 2 };
    if (edge === "right") return { x: all.x + all.w - box.w };
    if (edge === "top") return { y: all.y };
    if (edge === "middle") return { y: all.y + (all.h - box.h) / 2 };
    return { y: all.y + all.h - box.h };
  };
  return new Map(boxes.map((box) => [box.id, place(box)]));
}

/** Spreads boxes so the gaps between them are equal. The outer two stay. */
export function spreadBoxes(boxes: readonly Boxed[], axis: "x" | "y"): Moves {
  const size = axis === "x" ? "w" : "h";
  const sorted = [...boxes].sort((a, b) => a[axis] + a[size] / 2 - (b[axis] + b[size] / 2));
  const [first, last] = [sorted[0], sorted.at(-1)];
  if (!first || !last || sorted.length < 3) return new Map();
  const taken = sorted.reduce((sum, box) => sum + box[size], 0);
  const gap = (last[axis] + last[size] - first[axis] - taken) / (sorted.length - 1);
  let at = first[axis];
  return new Map(
    sorted.map((box) => {
      const move: Partial<Box> = { [axis]: at };
      at += box[size] + gap;
      return [box.id, move];
    }),
  );
}

/** Lays boxes out as a grid in reading order, from the top-left corner of them all. */
export function tidyBoxes(boxes: readonly Boxed[], gap = 24): Moves {
  const all = unionOf(boxes);
  if (!all) return new Map();
  const cellW = Math.max(...boxes.map((box) => box.w)) + gap;
  const cellH = Math.max(...boxes.map((box) => box.h)) + gap;
  // Boxes whose middles fall in one cell height count as one row.
  const row = (box: Box) => Math.round((box.y - all.y) / cellH);
  const sorted = [...boxes].sort((a, b) => row(a) - row(b) || a.x - b.x);
  const columns = Math.max(1, Math.min(boxes.length, Math.round(Math.sqrt((boxes.length * Math.max(1, all.w) * cellH) / (Math.max(1, all.h) * cellW)))));
  return new Map(sorted.map((box, i) => [box.id, { x: all.x + (i % columns) * cellW, y: all.y + Math.floor(i / columns) * cellH }]));
}

/** A guide line in world units. */
export interface GuideLine {
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}
export interface Snap {
  dx: number;
  dy: number;
  lines: GuideLine[];
}

const stops = (box: Box, axis: "x" | "y"): number[] =>
  axis === "x" ? [box.x, box.x + box.w / 2, box.x + box.w] : [box.y, box.y + box.h / 2, box.y + box.h];

/** The nudge that lines a moving box up with an edge or middle of another box, within `reach`. */
export function snapBox(box: Box, others: readonly Box[], reach: number): Snap {
  const nudge = (axis: "x" | "y"): { by: number; line?: GuideLine } => {
    let best: { by: number; line?: GuideLine } = { by: 0 };
    let nearest = reach;
    for (const other of others) {
      for (const target of stops(other, axis)) {
        for (const own of stops(box, axis)) {
          const distance = Math.abs(target - own);
          if (distance > nearest || (distance === nearest && best.line)) continue;
          nearest = distance;
          const span = unionOf([box, other]) as Box;
          const [from, to] = axis === "x" ? [span.y, span.y + span.h] : [span.x, span.x + span.w];
          best = { by: target - own, line: { axis, at: target, from, to } };
        }
      }
    }
    return best;
  };
  const [x, y] = [nudge("x"), nudge("y")];
  return { dx: x.by, dy: y.by, lines: [x.line, y.line].filter((line) => line !== undefined) };
}

/** True when the point lies inside the polygon, by the even-odd rule. */
export function insidePolygon(points: readonly Point[], at: Point): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a, b] = [points[i] as Point, points[j] as Point];
    if (a.y > at.y !== b.y > at.y && at.x < ((b.x - a.x) * (at.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The distance from a point to a line segment. */
export function segmentDistance(at: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / length));
  return Math.hypot(at.x - a.x - t * dx, at.y - a.y - t * dy);
}

/** True when a line segment touches a box. It clips the segment against each pair of sides. */
export function segmentMeets(a: Point, b: Point, box: Box): boolean {
  let [from, to] = [0, 1];
  for (const [start, step, low, high] of [[a.x, b.x - a.x, box.x, box.x + box.w], [a.y, b.y - a.y, box.y, box.y + box.h]] as const) {
    if (step === 0) {
      if (start < low || start > high) return false;
      continue;
    }
    const [t1, t2] = [(low - start) / step, (high - start) / step];
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
  }
  return from <= to;
}
