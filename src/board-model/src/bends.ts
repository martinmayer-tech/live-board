import type { Point } from "./connect.ts";

/** The places that a person bends a connector at, as `x,y` pairs in world units (ADR-0151). */
export const MAX_BENDS = 20;
const PAIRS = /^-?\d{1,8},-?\d{1,8}(?: -?\d{1,8},-?\d{1,8})*$/;

export const isBends = (value: unknown): value is string =>
  typeof value === "string" && (value === "" || (value.length <= MAX_BENDS * 20 && PAIRS.test(value) && value.split(" ").length <= MAX_BENDS));

export const bendsOf = (bends: string): Point[] =>
  bends ? bends.split(" ").map((pair) => pair.split(",").map(Number) as [number, number]).map(([x, y]) => ({ x, y })) : [];

// Adding zero turns -0 into 0.
export const joinBends = (points: readonly Point[]): string => points.slice(0, MAX_BENDS).map(({ x, y }) => `${Math.round(x) + 0},${Math.round(y) + 0}`).join(" ");

export const moveBends = (bends: string, dx: number, dy: number): string => joinBends(bendsOf(bends).map(({ x, y }) => ({ x: x + dx, y: y + dy })));
