import { POSITION_LIMIT } from "./address.ts";
import type { Cursor, View } from "./presence.ts";
import { fieldsOf } from "./read-values.ts";
import { visibleText } from "./visible-text.ts";

/** The longest walk that a person records (ADR-0146). */
export const MAX_WALK_MS = 5 * 60_000;
/** One step in each tenth of a second, and a few to spare. */
export const MAX_WALK_STEPS = 3100;
export const MAX_WALK_TITLE = 80;

/** The name of a walk as others see it. */
export const walkTitle = (title: string): string => visibleText(title, MAX_WALK_TITLE).trim();

/** What a person saw at a moment: milliseconds since the start, then the view, then the pointer if there was one. */
export type WalkStep = readonly number[];
/** A walk through a board: the view and the pointer of a person over time. */
export interface WalkTrack {
  ms: number;
  steps: readonly WalkStep[];
}

const isPlace = (value: unknown): value is number => Number.isFinite(value) && Math.abs(value as number) <= POSITION_LIMIT;

/** Returns the track, or `undefined` for one that no page records. */
export function readTrack(value: unknown): WalkTrack | undefined {
  const { ms, steps } = fieldsOf(value);
  if (!Number.isSafeInteger(ms) || (ms as number) < 1 || (ms as number) > MAX_WALK_MS || !Array.isArray(steps) || steps.length < 1 || steps.length > MAX_WALK_STEPS) return undefined;
  let last = -1;
  for (const step of steps as unknown[]) {
    if (!Array.isArray(step) || (step.length !== 5 && step.length !== 7) || !step.every(isPlace)) return undefined;
    const [at, , , w, h] = step as [number, number, number, number, number];
    if (at <= last || at > (ms as number) || w <= 0 || h <= 0) return undefined;
    last = at;
  }
  return (steps[0] as WalkStep)[0] === 0 ? { ms: ms as number, steps: steps as WalkStep[] } : undefined;
}

/** One step of a walk, in whole units so that a track stays small. */
export function walkStep(at: number, view: View, cursor: Cursor | null): WalkStep {
  return [at, view.x, view.y, Math.max(1, view.w), Math.max(1, view.h), ...(cursor ? [cursor.x, cursor.y] : [])].map(Math.round);
}

/** The view and the pointer at a moment of a walk. Between two steps, both move evenly. */
export function walkAt({ steps }: WalkTrack, at: number): { view: View; cursor: Cursor | null } {
  let [low, high] = [0, steps.length - 1];
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((steps[middle]?.[0] as number) <= at) low = middle;
    else high = middle - 1;
  }
  const from = steps[low] as WalkStep;
  const to = steps[low + 1] ?? from;
  const [start, end] = [from[0] as number, to[0] as number];
  const share = end === start ? 0 : Math.max(0, (at - start) / (end - start));
  const value = (i: number): number => (from[i] as number) + ((to[i] as number) - (from[i] as number)) * share;
  const pointer = from.length === 7;
  return {
    view: { x: value(1), y: value(2), w: value(3), h: value(4) },
    // A pointer that leaves the board stays where it was until then.
    cursor: pointer ? (to.length === 7 ? { x: value(5), y: value(6) } : { x: from[5] as number, y: from[6] as number }) : null,
  };
}
