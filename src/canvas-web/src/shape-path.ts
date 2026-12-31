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

const OUTLINES: Record<ShapeName, (w: number, h: number) => Point[]> = {
  rect: (w, h) => [p(0, 0), p(w, 0), p(w, h), p(0, h)],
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
};

export function shapeOutline(shape: ShapeName, w: number, h: number): Point[] {
  return OUTLINES[shape](w, h);
}

/** Lines that a shape draws inside its outline, such as the lid of a cylinder. */
export function shapeDetails(shape: ShapeName, w: number, h: number): Point[][] {
  return shape === "cylinder" ? [arc(w / 2, lid(h) / 2, w / 2, lid(h) / 2, 0, TURN / 2, 24)] : [];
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
