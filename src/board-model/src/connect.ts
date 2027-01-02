import { bendsOf } from "./bends.ts";
import type { ElementOf, ShapeName } from "./elements.ts";

/** Where connectors start, end, and run. Every page and the export read these, so they agree (ADR-0114). */
export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  w: number;
  h: number;
}
export type Side = "top" | "right" | "bottom" | "left";
export type LineEnd = Point & { side: Side };
export type RawConnector = ElementOf<"connector">;
/** A connector with its ends in place, and the box around its line. `hops` holds the places where it jumps over others. */
export type ConnectorItem = RawConnector & Rect & { startX: number; startY: number; startSide: Side; endX: number; endY: number; endSide: Side; hops: string };
/** Anything that a connector can join. */
export type Target = Rect & { id: string; shape?: ShapeName };

const NORMALS: Record<Side, readonly [number, number]> = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };
const PLACES: Record<Side, readonly [number, number]> = { top: [0.5, 0], right: [1, 0.5], bottom: [0.5, 1], left: [0, 0.5] };
/** How far each outline sits inside its box at the middle of a side, as a part of the box. */
const INSETS: Partial<Record<ShapeName, Partial<Record<Side, number>>>> = {
  triangle: { right: 0.25, left: 0.25 },
  parallelogram: { right: 0.1, left: 0.1 },
  document: { bottom: 0.08 },
  star: { right: 0.2284, bottom: 0.3, left: 0.2284 },
  arrow: { top: 0.25, bottom: 0.25 },
  cloud: { top: 0.07, right: 0.07, bottom: 0.07, left: 0.07 },
  rightTriangle: { top: 0.5, right: 0.5 },
  trapezoid: { right: 0.1, left: 0.1 },
  pentagon: { right: 0.0363, left: 0.0363 },
  heart: { top: 0.24, right: 0.087, left: 0.087 },
  arrowBoth: { top: 0.25, bottom: 0.25 },
  chevron: { left: 0.2 },
  speech: { bottom: 0.2 },
  tape: { right: 0.03, left: 0.03 },
  documents: { bottom: 0.0526 },
  storedData: { right: 0.15 },
  manualInput: { top: 0.125 },
  manualStep: { right: 0.1, left: 0.1 },
  paperTape: { top: 0.08, bottom: 0.08 },
  package: { top: 0.2 },
  component: { left: 0.1 },
  person: { right: 0.37, left: 0.37 },
  laptop: { right: 0.12, left: 0.12 },
};
/** How far an elbow runs straight out of an object before it turns. */
const STUB = 20;
const BEND_COST = 20;
const REVERSE_COST = 1e6;
const CURVE_STEPS = 24;

/** The point where a connector meets one side of an object. */
export function anchorOf(target: Rect & { shape?: ShapeName }, side: Side): Point {
  const [px, py] = PLACES[side];
  const [nx, ny] = NORMALS[side];
  const inset = (target.shape && INSETS[target.shape]?.[side]) ?? 0;
  return { x: target.x + target.w * (px - nx * inset), y: target.y + target.h * (py - ny * inset) };
}

/** The side of `from` that looks at `to`, across the wider gap between them. */
export function sideToward(from: Rect, to: Rect): Side {
  const dx = to.x + to.w / 2 - from.x - from.w / 2;
  const dy = to.y + to.h / 2 - from.y - from.h / 2;
  const across = Math.abs(dx) - (from.w + to.w) / 2;
  const down = Math.abs(dy) - (from.h + to.h) / 2;
  if (across >= down) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "bottom" : "top";
}

/** Puts both ends of a connector in place. An end whose object is gone rests where it last was. */
export function resolveConnector(raw: RawConnector, targets: ReadonlyMap<string, Target>): ConnectorItem {
  const [from, to] = [targets.get(raw.from), targets.get(raw.to)];
  const fromBox: Target = from ?? { id: "", x: raw.fromX, y: raw.fromY, w: 0, h: 0 };
  const toBox: Target = to ?? { id: "", x: raw.toX, y: raw.toY, w: 0, h: 0 };
  const startSide = from && raw.fromSide !== "auto" ? raw.fromSide : sideToward(fromBox, toBox);
  const endSide = to && raw.toSide !== "auto" ? raw.toSide : sideToward(toBox, fromBox);
  const [start, end] = [anchorOf(fromBox, startSide), anchorOf(toBox, endSide)];
  const line = {
    ...raw,
    from: fromBox.id,
    to: toBox.id,
    startX: start.x,
    startY: start.y,
    startSide,
    endX: end.x,
    endY: end.y,
    endSide,
    hops: "",
  };
  return { ...line, ...boundsOf(connectorPoints(line)) };
}

function boundsOf(points: readonly Point[]): Rect {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

type Line = Pick<ConnectorItem, "route" | "startX" | "startY" | "startSide" | "endX" | "endY" | "endSide"> & { bends?: string };

/** The line of a connector as points in world units, from start to end. */
export function connectorPoints(line: Line): Point[] {
  const start: LineEnd = { x: line.startX, y: line.startY, side: line.startSide };
  const end: LineEnd = { x: line.endX, y: line.endY, side: line.endSide };
  const bends = bendsOf(line.bends ?? "");
  if (line.route === "straight") return [plain(start), ...bends, plain(end)];
  if (line.route === "curved") return curve(start, end, bends);
  return bends.length ? elbowThrough(start, end, bends) : elbow(start, end);
}

const plain = ({ x, y }: Point): Point => ({ x, y });
const out = (end: LineEnd, by: number): Point => ({ x: end.x + NORMALS[end.side][0] * by, y: end.y + NORMALS[end.side][1] * by });

/** A smooth line that leaves and enters by its sides, and runs on through each bend. */
function curve(start: LineEnd, end: LineEnd, bends: readonly Point[]): Point[] {
  const stops = [plain(start), ...bends, plain(end)];
  /** The handle beside a stop, towards the next one or back to the last one. */
  const handle = (at: number, step: 1 | -1): Point => {
    const [here, other] = [stops[at] as Point, stops[at + step] as Point];
    const far = Math.hypot(other.x - here.x, other.y - here.y);
    if (at === 0) return out(start, Math.max(24, far * 0.4));
    if (at === stops.length - 1) return out(end, Math.max(24, far * 0.4));
    const [before, after] = [stops[at - 1] as Point, stops[at + 1] as Point];
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    return { x: here.x + ((after.x - before.x) / length) * far * 0.35 * step, y: here.y + ((after.y - before.y) / length) * far * 0.35 * step };
  };
  return stops.slice(1).flatMap((stop, i) => arc(stops[i] as Point, handle(i, 1), handle(i + 1, -1), stop).slice(i === 0 ? 0 : 1));
}

function arc(start: Point, a: Point, b: Point, end: Point): Point[] {
  return Array.from({ length: CURVE_STEPS + 1 }, (_, i) => {
    const t = i / CURVE_STEPS;
    const u = 1 - t;
    const at = (p0: number, p1: number, p2: number, p3: number) => u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
    return { x: at(start.x, a.x, b.x, end.x), y: at(start.y, a.y, b.y, end.y) };
  });
}

/** Picks the shortest line of right angles that leaves and enters by the chosen sides. */
function elbow(start: LineEnd, end: LineEnd): Point[] {
  const [nx, ny] = NORMALS[start.side];
  const [mx, my] = NORMALS[end.side];
  const ahead = (end.x - start.x) * nx + (end.y - start.y) * ny;
  // Two objects that face each other over a small gap share it.
  const stub = nx === -mx && ny === -my && ahead > 0 ? Math.min(STUB, ahead / 2) : STUB;
  const [a, b] = [out(start, stub), out(end, stub)];
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  // The first of equal lines wins, so a step turns halfway.
  const ways: Point[][] = [
    [{ x: middle.x, y: a.y }, { x: middle.x, y: b.y }],
    [{ x: a.x, y: middle.y }, { x: b.x, y: middle.y }],
    [{ x: b.x, y: a.y }],
    [{ x: a.x, y: b.y }],
  ];
  const lines = ways.map((way) => tidyLine([plain(start), a, ...way, b, plain(end)]));
  return lines.reduce((best, line) => (costOf(line) < costOf(best) ? line : best));
}

/** A line of right angles through each bend, with few corners and no way back. */
function elbowThrough(start: LineEnd, end: LineEnd, bends: readonly Point[]): Point[] {
  const best = (lines: readonly Point[][]): Point[] => lines.reduce((least, line) => (costOf(line) < costOf(least) ? line : least));
  let lines: Point[][] = [[plain(start), out(start, STUB)]];
  for (const stop of [...bends, out(end, STUB)]) {
    // The best line that arrives up or down, and the best one that arrives from a side. The next stop decides between them.
    const ways = lines.map((line) => {
      const last = line.at(-1) as Point;
      return [tidyLine([...line, { x: stop.x, y: last.y }, stop]), tidyLine([...line, { x: last.x, y: stop.y }, stop])] as const;
    });
    lines = [best(ways.map(([upright]) => upright)), best(ways.map(([, flat]) => flat))];
  }
  return best(lines.map((line) => tidyLine([...line, plain(end)])));
}

/** Above zero when three points on right angles run straight on, below zero when they turn back, and zero at a corner. */
const onward = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);

/** Leaves out points that repeat, or lie on the way between their neighbours. */
function tidyLine(points: readonly Point[]): Point[] {
  const kept: Point[] = [];
  for (const point of points) {
    const [before, last] = [kept.at(-2), kept.at(-1)];
    if (last && last.x === point.x && last.y === point.y) continue;
    if (before && last && onward(before, last, point) > 0) kept.pop();
    kept.push(point);
  }
  return kept;
}

function costOf(line: readonly Point[]): number {
  let cost = line.length * BEND_COST;
  for (let i = 1; i < line.length; i++) {
    const [a, b, c] = [line[i - 1] as Point, line[i] as Point, line[i + 1]];
    cost += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (c && onward(a, b, c) < 0) cost += REVERSE_COST;
  }
  return cost;
}

const lengthOf = (line: readonly Point[]): number => line.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.x - (line[i] as Point).x, point.y - (line[i] as Point).y), 0);

/** The point halfway along a line, where the label of a connector sits. */
export const middleOf = (points: readonly Point[]): Point => pointAlong(points, lengthOf(points) / 2);

/** How far along a line the place nearest to a point is, from `least` on. */
function placeAlong(line: readonly Point[], at: Point, least: number): number {
  let [walked, best, gap] = [0, least, Number.POSITIVE_INFINITY];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1] as Point, line[i] as Point];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const part = length === 0 ? 0 : Math.max(0, Math.min(1, ((at.x - a.x) * (b.x - a.x) + (at.y - a.y) * (b.y - a.y)) / (length * length)));
    const far = Math.hypot(a.x + (b.x - a.x) * part - at.x, a.y + (b.y - a.y) * part - at.y);
    const place = walked + length * part;
    if (place >= least && far < gap - 1e-6) [best, gap] = [place, far];
    walked += length;
  }
  return best;
}

/** The point `along` a line from its start. */
function pointAlong(line: readonly Point[], along: number): Point {
  let left = along;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1] as Point, line[i] as Point];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= length && length > 0) return { x: a.x + ((b.x - a.x) * left) / length, y: a.y + ((b.y - a.y) * left) / length };
    left -= length;
  }
  return plain(line.at(-1) as Point);
}

/** The middle of each stretch between the ends and the bends, where a person pulls out a new bend (ADR-0151). */
export function stretchMiddles(line: Line): Point[] {
  const points = connectorPoints(line);
  const length = lengthOf(points);
  const stops = [0];
  for (const bend of bendsOf(line.bends ?? "")) stops.push(placeAlong(points, bend, stops.at(-1) as number));
  return [...stops.slice(1), length].map((stop, i) => pointAlong(points, (stop + (stops[i] as number)) / 2));
}
