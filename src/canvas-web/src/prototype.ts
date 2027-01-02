import type { BoardItem } from "board-model";
import type { Point } from "./camera.ts";
import { overlaps } from "./geometry.ts";
import type { FrameItem } from "./item-shape.ts";

/** The frames of a board as the screens of a prototype, or the slides of a talk (ADR-0118). */
export const isFrame = (item: BoardItem): item is FrameItem => item.kind === "frame";
export const frameName = (frame: FrameItem): string => frame.text.trim() || "Frame";

/**
 * Frames that a person put in order, and then the others from left to right, and row by row (ADR-0146).
 * A frame joins a row when its top lies above the middle of the first one.
 */
export function framesInOrder(items: readonly BoardItem[]): FrameItem[] {
  const rows: FrameItem[][] = [];
  for (const frame of items.filter(isFrame).sort((a, b) => a.y - b.y)) {
    const [first] = rows.at(-1) ?? [];
    if (first && frame.y < first.y + first.h / 2) rows.at(-1)?.push(frame);
    else rows.push([frame]);
  }
  const placed = rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
  return placed.sort((a, b) => (a.step || Infinity) - (b.step || Infinity) || 0);
}

/** The frame that plays before or after another one. Hidden ones stay out. */
export function slideBeside(frames: readonly FrameItem[], at: number, by: 1 | -1): FrameItem | undefined {
  const others = by === 1 ? frames.slice(at + 1) : frames.slice(0, Math.max(0, at)).reverse();
  return others.find((frame) => !frame.skip);
}

/** The place among the slides, such as "2 of 5". */
export function slidePlace(frames: readonly FrameItem[], frame: FrameItem): string {
  const slides = frames.filter(({ skip }) => !skip);
  return frame.skip ? "hidden" : `${slides.indexOf(frame) + 1} of ${slides.length}`;
}

/** The steps that move a frame by one place. Every frame gets a step, so the order stays when frames move. */
export function stepsAfterMove(frames: readonly FrameItem[], id: string, by: 1 | -1): Map<string, { step: number }> {
  const ids = frames.map((frame) => frame.id);
  const at = ids.indexOf(id);
  const other = ids[at + by];
  if (at < 0 || other === undefined) return new Map();
  ids[at] = other;
  ids[at + by] = id;
  return new Map(ids.map((each, i) => [each, { step: i + 1 }]));
}

/** The place on the board under the pointer, while a frame fills a part of the page. Nothing lies beside the frame. */
export function slidePoint(frame: Pick<FrameItem, "x" | "y" | "w" | "h">, shown: { left: number; top: number; width: number; height: number }, at: { clientX: number; clientY: number }): Point | null {
  const scale = Math.min(shown.width / frame.w, shown.height / frame.h);
  const x = (at.clientX - shown.left - (shown.width - frame.w * scale) / 2) / scale;
  const y = (at.clientY - shown.top - (shown.height - frame.h * scale) / 2) / scale;
  return x >= 0 && y >= 0 && x <= frame.w && y <= frame.h ? { x: frame.x + x, y: frame.y + y } : null;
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
