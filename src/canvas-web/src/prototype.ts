import type { BoardItem } from "board-model";
import { overlaps } from "./geometry.ts";
import type { FrameItem } from "./item-shape.ts";

/** The frames of a board as the screens of a prototype, or the slides of a talk (ADR-0118). */
export const isFrame = (item: BoardItem): item is FrameItem => item.kind === "frame";
export const frameName = (frame: FrameItem): string => frame.text.trim() || "Frame";

/** Frames from left to right, and row by row. A frame joins a row when its top lies above the middle of the first one. */
export function framesInOrder(items: readonly BoardItem[]): FrameItem[] {
  const rows: FrameItem[][] = [];
  for (const frame of items.filter(isFrame).sort((a, b) => a.y - b.y)) {
    const [first] = rows.at(-1) ?? [];
    if (first && frame.y < first.y + first.h / 2) rows.at(-1)?.push(frame);
    else rows.push([frame]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
}

/** What a frame shows while it plays: itself, and everything that touches it apart from other frames. */
export function screenOf(items: readonly BoardItem[], frame: FrameItem): BoardItem[] {
  return items.filter((item) => item.id === frame.id || (!isFrame(item) && overlaps(item, frame)));
}

/** The places in a frame that open another one. */
export function hotspots(items: readonly BoardItem[], frame: FrameItem): { item: BoardItem; to: FrameItem }[] {
  const frames = new Map(items.filter(isFrame).map((other) => [other.id, other]));
  return screenOf(items, frame).flatMap((item) => {
    const to = "link" in item ? frames.get(item.link) : undefined;
    return to ? [{ item, to }] : [];
  });
}
