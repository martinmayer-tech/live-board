import type { ShapeName } from "board-model";
import type { Point } from "./camera.ts";

/**
 * Each shape as points in its own box. The renderer, the hit test, the connectors, and the export
 * all read these, so they agree on where a shape ends (ADR-0113).
 */
const TURN = 2 * Math.PI;
const p = (x: number, y: number): Point => ({ x, y });

/** Points along an ellipse, from one angle to another. */
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number, steps: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return p(cx + rx * Math.cos(angle), cy + ry * Math.sin(angle));
  });
}

export function roundedRect(w: number, h: number, radius: number): Point[] {
  const r = Math.min(radius, w / 2, h / 2);
  const quarter = TURN / 4;
  return [
    ...arc(r, r, r, r, 2 * quarter, 3 * quarter, 8),
    ...arc(w - r, r, r, r, 3 * quarter, 4 * quarter, 8),
    ...arc(w - r, h - r, r, r, 0, quarter, 8),
    ...arc(r, h - r, r, r, quarter, 2 * quarter, 8),
  ];
}

const lid = (h: number): number => Math.min(h / 4, 24);

const QUARTER = TURN / 4;
/** A ring inside the box, as a line that ends where it starts. */
const ring = (w: number, h: number, part = 1, cx = 0.5, cy = 0.5): Point[] => arc(w * cx, h * cy, (w / 2) * part, (h / 2) * part, 0, TURN, 36);
/** Points given as parts of the box. */
const at = (w: number, h: number, ...places: (readonly [number, number])[]): Point[] => places.map(([x, y]) => p(w * x, h * y));
/** A wave from one side to the other, around a height. */
const wave = (w: number, h: number, middle: number, from: number, to: number): Point[] =>
  Array.from({ length: 25 }, (_, i) => p(w * (from + ((to - from) * i) / 24), h * middle + h * 0.08 * Math.sin((TURN * i) / 24) * Math.sign(from - to)));
const TAPE_TEETH = 5;

const OUTLINES: Record<ShapeName, (w: number, h: number) => Point[]> = {
  rect: (w, h) => [p(0, 0), p(w, 0), p(w, h), p(0, h)],
  classBox: (w, h) => [p(0, 0), p(w, 0), p(w, h), p(0, h)],
  round: (w, h) => roundedRect(w, h, 16),
  ellipse: (w, h) => arc(w / 2, h / 2, w / 2, h / 2, 0, TURN, 48).slice(1),
  diamond: (w, h) => [p(w / 2, 0), p(w, h / 2), p(w / 2, h), p(0, h / 2)],
  triangle: (w, h) => [p(w / 2, 0), p(w, h), p(0, h)],
  parallelogram: (w, h) => [p(w * 0.2, 0), p(w, 0), p(w * 0.8, h), p(0, h)],
  hexagon: (w, h) => [p(w * 0.2, 0), p(w * 0.8, 0), p(w, h / 2), p(w * 0.8, h), p(w * 0.2, h), p(0, h / 2)],
  cylinder: (w, h) => [
    ...arc(w / 2, lid(h) / 2, w / 2, lid(h) / 2, TURN / 2, TURN, 24),
    ...arc(w / 2, h - lid(h) / 2, w / 2, lid(h) / 2, 0, TURN / 2, 24),
  ],
  document: (w, h) => [
    p(0, 0),
    p(w, 0),
    ...Array.from({ length: 25 }, (_, i) => p(w - (w * i) / 24, h * 0.92 + h * 0.08 * Math.sin((TURN * i) / 24))),
  ],
  star: (w, h) =>
    Array.from({ length: 10 }, (_, i) => {
      const reach = i % 2 ? 0.4 : 1;
      const angle = (TURN * i) / 10 - TURN / 4;
      return p(w / 2 + (w / 2) * reach * Math.cos(angle), h / 2 + (h / 2) * reach * Math.sin(angle));
    }),
  arrow: (w, h) => [p(0, h * 0.25), p(w * 0.6, h * 0.25), p(w * 0.6, 0), p(w, h / 2), p(w * 0.6, h), p(w * 0.6, h * 0.75), p(0, h * 0.75)],
  cloud: (w, h) =>
    Array.from({ length: 96 }, (_, i) => {
      // Eight bumps around an ellipse.
      const angle = (TURN * i) / 96;
      const reach = 0.86 + 0.14 * Math.abs(Math.sin(angle * 4));
      return p(w / 2 + (w / 2) * reach * Math.cos(angle), h / 2 + (h / 2) * reach * Math.sin(angle));
    }),
  pentagon: (w, h) => at(w, h, [0.5, 0], [1, 0.382], [0.809, 1], [0.191, 1], [0, 0.382]),
  octagon: (w, h) => at(w, h, [0.293, 0], [0.707, 0], [1, 0.293], [1, 0.707], [0.707, 1], [0.293, 1], [0, 0.707], [0, 0.293]),
  plus: (w, h) => at(w, h, [0.33, 0], [0.67, 0], [0.67, 0.33], [1, 0.33], [1, 0.67], [0.67, 0.67], [0.67, 1], [0.33, 1], [0.33, 0.67], [0, 0.67], [0, 0.33], [0.33, 0.33]),
  chevron: (w, h) => at(w, h, [0, 0], [0.8, 0], [1, 0.5], [0.8, 1], [0, 1], [0.2, 0.5]),
  trapezoid: (w, h) => at(w, h, [0.2, 0], [0.8, 0], [1, 1], [0, 1]),
  rightTriangle: (w, h) => at(w, h, [0, 0], [1, 1], [0, 1]),
  arrowBoth: (w, h) => at(w, h, [0, 0.5], [0.25, 0], [0.25, 0.25], [0.75, 0.25], [0.75, 0], [1, 0.5], [0.75, 1], [0.75, 0.75], [0.25, 0.75], [0.25, 1]),
  speech: (w, h) => at(w, h, [0, 0], [1, 0], [1, 0.8], [0.4, 0.8], [0.18, 1], [0.2, 0.8], [0, 0.8]),
  heart: (w, h) =>
    Array.from({ length: 48 }, (_, i) => {
      const t = (TURN * i) / 48;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return p(w * (0.5 + Math.sin(t) ** 3 / 2), (h * (11.95 - y)) / 28.95);
    }),
  // A strip that somebody tore off a roll.
  tape: (w, h) => {
    const tooth = w * 0.03;
    const teeth = (x: number, way: 1 | -1) => Array.from({ length: 2 * TAPE_TEETH + 1 }, (_, i) => p(x + way * (i % 2 ? tooth : 0), (h * (way < 0 ? i : 2 * TAPE_TEETH - i)) / (2 * TAPE_TEETH)));
    return [...teeth(w, -1), ...teeth(0, 1)];
  },
  process: (w, h) => at(w, h, [0, 0], [1, 0], [1, 1], [0, 1]),
  manualInput: (w, h) => at(w, h, [0, 0.25], [1, 0], [1, 1], [0, 1]),
  manualStep: (w, h) => at(w, h, [0, 0], [1, 0], [0.8, 1], [0.2, 1]),
  delay: (w, h) => [p(0, 0), ...arc(w * 0.7, h / 2, w * 0.3, h / 2, -QUARTER, QUARTER, 24), p(0, h)],
  display: (w, h) => [p(0, h / 2), p(w * 0.17, 0), ...arc(w * 0.8, h / 2, w * 0.2, h / 2, -QUARTER, QUARTER, 24), p(w * 0.17, h)],
  storedData: (w, h) => [...arc(w, h / 2, w * 0.15, h / 2, 3 * QUARTER, QUARTER, 24), ...arc(w * 0.15, h / 2, w * 0.15, h / 2, QUARTER, 3 * QUARTER, 24)],
  internalStorage: (w, h) => at(w, h, [0, 0], [1, 0], [1, 1], [0, 1]),
  offPage: (w, h) => at(w, h, [0, 0], [1, 0], [1, 0.7], [0.5, 1], [0, 0.7]),
  documents: (w, h) => [...at(w, h, [0, 0.16], [0.05, 0.16], [0.05, 0.08], [0.1, 0.08], [0.1, 0], [1, 0], [1, 0.76], [0.95, 0.76], [0.95, 0.84], [0.9, 0.84]), ...wave(w, h, 0.92, 0.9, 0)],
  cutCorner: (w, h) => at(w, h, [0.2, 0], [1, 0], [1, 1], [0, 1], [0, 0.25]),
  paperTape: (w, h) => [...wave(w, h, 0.08, 0, 1), ...wave(w, h, 0.92, 1, 0)],
  junction: (w, h) => OUTLINES.ellipse(w, h),
  joinOr: (w, h) => OUTLINES.ellipse(w, h),
  eventMiddle: (w, h) => OUTLINES.ellipse(w, h),
  eventEnd: (w, h) => OUTLINES.ellipse(w, h),
  eventMessage: (w, h) => OUTLINES.ellipse(w, h),
  eventTimer: (w, h) => OUTLINES.ellipse(w, h),
  gatewayOnly: (w, h) => OUTLINES.diamond(w, h),
  gatewayAll: (w, h) => OUTLINES.diamond(w, h),
  gatewayAny: (w, h) => OUTLINES.diamond(w, h),
  noteCorner: (w, h) => at(w, h, [0, 0], [0.8, 0], [1, 0.2], [1, 1], [0, 1]),
  package: (w, h) => at(w, h, [0, 0], [0.4, 0], [0.4, 0.2], [1, 0.2], [1, 1], [0, 1]),
  component: (w, h) => at(w, h, [0.1, 0], [1, 0], [1, 1], [0.1, 1], [0.1, 0.8], [0, 0.8], [0, 0.6], [0.1, 0.6], [0.1, 0.4], [0, 0.4], [0, 0.2], [0.1, 0.2]),
  cube: (w, h) => at(w, h, [0, 0.2], [0.2, 0], [1, 0], [1, 0.8], [0.8, 1], [0, 1]),
  person: (w, h) => [
    ...arc(w / 2, h, w / 2, h * 0.42, 2 * QUARTER, 2.83 * QUARTER, 12),
    ...arc(w / 2, h * 0.27, w * 0.25, h * 0.27, 1.22 * QUARTER, 4.78 * QUARTER, 32),
    ...arc(w / 2, h, w / 2, h * 0.42, 3.17 * QUARTER, 4 * QUARTER, 12),
  ],
  server: (w, h) => at(w, h, [0, 0], [1, 0], [1, 1], [0, 1]),
  laptop: (w, h) => at(w, h, [0.12, 0], [0.88, 0], [0.88, 0.8], [1, 1], [0, 1], [0.12, 0.8]),
  phone: (w, h) => roundedRect(w, h, Math.min(w, h) * 0.15),
  monitor: (w, h) => at(w, h, [0, 0], [1, 0], [1, 0.78], [0.58, 0.78], [0.58, 0.92], [0.75, 0.92], [0.75, 1], [0.25, 1], [0.25, 0.92], [0.42, 0.92], [0.42, 0.78], [0, 0.78]),
  firewall: (w, h) => at(w, h, [0, 0], [1, 0], [1, 1], [0, 1]),
  router: (w, h) => OUTLINES.ellipse(w, h),
};

/** A line with an arrow head at each end, through the middle of a round shape. */
const bothWays = (w: number, h: number, flat: boolean): Point[][] => {
  const turn = (places: (readonly [number, number])[]) => at(w, h, ...places.map(([x, y]) => (flat ? ([x, y] as const) : ([y, x] as const))));
  return [turn([[0.2, 0.5], [0.8, 0.5]]), turn([[0.28, 0.42], [0.2, 0.5], [0.28, 0.58]]), turn([[0.72, 0.42], [0.8, 0.5], [0.72, 0.58]])];
};

const DETAILS: Partial<Record<ShapeName, (w: number, h: number) => Point[][]>> = {
  cylinder: (w, h) => [arc(w / 2, lid(h) / 2, w / 2, lid(h) / 2, 0, TURN / 2, 24)],
  process: (w, h) => [at(w, h, [0.1, 0], [0.1, 1]), at(w, h, [0.9, 0], [0.9, 1])],
  internalStorage: (w, h) => [at(w, h, [0.12, 0], [0.12, 1]), at(w, h, [0, 0.18], [1, 0.18])],
  documents: (w, h) => [at(w, h, [0.05, 0.16], [0.9, 0.16], [0.9, 0.84]), at(w, h, [0.1, 0.08], [0.95, 0.08], [0.95, 0.76])],
  junction: (w, h) => [at(w, h, [0.146, 0.146], [0.854, 0.854]), at(w, h, [0.854, 0.146], [0.146, 0.854])],
  joinOr: (w, h) => [at(w, h, [0.5, 0], [0.5, 1]), at(w, h, [0, 0.5], [1, 0.5])],
  eventMiddle: (w, h) => [ring(w, h, 0.84)],
  // Rings side by side make the thick edge of an end.
  eventEnd: (w, h) => [ring(w, h, 0.95), ring(w, h, 0.9)],
  eventMessage: (w, h) => [at(w, h, [0.26, 0.35], [0.74, 0.35], [0.74, 0.65], [0.26, 0.65], [0.26, 0.35], [0.5, 0.52], [0.74, 0.35])],
  eventTimer: (w, h) => [ring(w, h, 0.66), at(w, h, [0.5, 0.28], [0.5, 0.5], [0.64, 0.58])],
  gatewayOnly: (w, h) => [at(w, h, [0.38, 0.36], [0.62, 0.64]), at(w, h, [0.62, 0.36], [0.38, 0.64])],
  gatewayAll: (w, h) => [at(w, h, [0.5, 0.3], [0.5, 0.7]), at(w, h, [0.3, 0.5], [0.7, 0.5])],
  gatewayAny: (w, h) => [ring(w, h, 0.4)],
  noteCorner: (w, h) => [at(w, h, [0.8, 0], [0.8, 0.2], [1, 0.2])],
  package: (w, h) => [at(w, h, [0, 0.2], [0.4, 0.2])],
  component: (w, h) => [0.2, 0.6].map((y) => at(w, h, [0.1, y], [0.2, y], [0.2, y + 0.2], [0.1, y + 0.2], [0.1, y])),
  cube: (w, h) => [at(w, h, [0, 0.2], [0.8, 0.2], [0.8, 1]), at(w, h, [0.8, 0.2], [1, 0])],
  server: (w, h) => [1, 2].map((i) => at(w, h, [0, i / 3], [1, i / 3])).concat([0, 1, 2].map((i) => at(w, h, [0.1, (i + 0.5) / 3], [0.25, (i + 0.5) / 3]))),
  laptop: (w, h) => [at(w, h, [0.12, 0.8], [0.88, 0.8]), at(w, h, [0.42, 0.91], [0.58, 0.91])],
  phone: (w, h) => [at(w, h, [0.4, 0.07], [0.6, 0.07]), at(w, h, [0.35, 0.93], [0.65, 0.93])],
  monitor: (w, h) => [at(w, h, [0.42, 0.78], [0.58, 0.78])],
  firewall: (w, h) => [
    ...[1, 2, 3].map((i) => at(w, h, [0, i / 4], [1, i / 4])),
    ...[0, 1, 2, 3].flatMap((row) => (row % 2 ? [0.33, 0.67] : [0.5]).map((x) => at(w, h, [x, row / 4], [x, (row + 1) / 4]))),
  ],
  router: (w, h) => [...bothWays(w, h, true), ...bothWays(w, h, false)],
};

export function shapeOutline(shape: ShapeName, w: number, h: number): Point[] {
  return OUTLINES[shape](w, h);
}

/** Lines that a shape draws inside its outline, such as the lid of a cylinder. */
export function shapeDetails(shape: ShapeName, w: number, h: number): Point[][] {
  return DETAILS[shape]?.(w, h) ?? [];
}

/** Cuts a line into dashes. A closed line goes back to its start. */
export function dashes(points: readonly Point[], closed: boolean, dash: number, gap: number): [Point, Point][] {
  const cuts: [Point, Point][] = [];
  const line = closed && points[0] ? [...points, points[0]] : points;
  // The place in the pattern, which carries over each corner.
  let phase = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1] as Point, line[i] as Point];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const along = (at: number): Point => p(a.x + ((b.x - a.x) * at) / length, a.y + ((b.y - a.y) * at) / length);
    let at = 0;
    while (at < length) {
      const inDash = phase < dash;
      const step = Math.min(length - at, (inDash ? dash : dash + gap) - phase);
      if (inDash) cuts.push([along(at), along(at + step)]);
      at += step;
      phase += step;
      if (phase >= dash + gap - 1e-9) phase = 0;
    }
  }
  return cuts;
}
