import { LANE_HEAD, lanesOf, type Lane } from "board-model";
import type { FrameItem } from "./item-shape.ts";
import type { Measure } from "./item-text.ts";

/** How a frame shows its lanes (ADR-0151). */
export const LANE_FONT = 14;
export const LANE_TINT = 0.06;
export const LANE_EDGE = 0.25;
const PADDING = 8;

/** The words, cut to fit a width. */
export function fitWords(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  let end = text.length;
  while (end > 0 && measure(`${text.slice(0, end)}…`) > width) end--;
  return end ? `${text.slice(0, end).trimEnd()}…` : "";
}

/** Each lane with the middle of its name, which reads upwards in a row. */
export function laneLabels(frame: FrameItem, measure: Measure): (Lane & { label: string; cx: number; cy: number; upright: boolean })[] {
  const upright = frame.laneWay === "rows";
  return lanesOf(frame).map((lane) => ({
    ...lane, upright,
    label: fitWords(lane.name, (upright ? lane.h : lane.w) - 2 * PADDING, (text) => measure(text, LANE_FONT, true)),
    cx: upright ? lane.x + LANE_HEAD / 2 : lane.x + lane.w / 2,
    cy: upright ? lane.y + lane.h / 2 : lane.y + LANE_HEAD / 2,
  }));
}
