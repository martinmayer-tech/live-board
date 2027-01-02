import type { Rect } from "./connect.ts";
import { columnShares } from "./table-text.ts";

/** The lanes of a frame: one name on each line, from the top or from the left (ADR-0151). */
export const MAX_LANES = 20;
export const MAX_LANE_NAME = 80;
/** The strip that holds the name of a lane. */
export const LANE_HEAD = 32;

export const isLanes = (value: unknown): value is string =>
  typeof value === "string" && !/[\r\t]/.test(value) && value.split("\n").length <= MAX_LANES && value.split("\n").every((name) => name.length <= MAX_LANE_NAME);

export const laneNames = (lanes: string): string[] => (lanes ? lanes.split("\n") : []);
/** A frame without lanes stores nothing, so a lane without a name keeps one space. */
export const joinLanes = (names: readonly string[]): string => names.map((name) => name.replace(/\s+/g, " ").trim().slice(0, MAX_LANE_NAME) || " ").join("\n");

export interface Lane extends Rect {
  name: string;
  /** The strip with the name. */
  head: Rect;
}

/** The place of each lane of a frame. Lanes in rows have their names on the left, and lanes in columns have them on top. */
export function lanesOf(frame: Rect & { lanes: string; laneWay: "rows" | "columns"; laneSizes: string }): Lane[] {
  const names = laneNames(frame.lanes);
  const shares = columnShares(frame.laneSizes, names.length);
  const all = shares.reduce((sum, share) => sum + share, 0);
  const rows = frame.laneWay === "rows";
  const long = rows ? frame.h : frame.w;
  let from = 0;
  return names.map((name, i) => {
    const size = ((shares[i] as number) / all) * long;
    const at = from;
    from += size;
    return rows
      ? { name: name.trim(), x: frame.x, y: frame.y + at, w: frame.w, h: size, head: { x: frame.x, y: frame.y + at, w: Math.min(LANE_HEAD, frame.w), h: size } }
      : { name: name.trim(), x: frame.x + at, y: frame.y, w: size, h: frame.h, head: { x: frame.x + at, y: frame.y, w: size, h: Math.min(LANE_HEAD, frame.h) } };
  });
}
