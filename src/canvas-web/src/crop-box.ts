import type { CORNERS, Crop } from "board-model";
import { resizeBox, type Box, type Handle } from "./geometry.ts";

export type Corners = (typeof CORNERS)[number];

/** The shapes that a person can hold a crop to, as width over height. Nothing is a free hand. */
export const RATIOS: readonly (readonly [name: string, ratio: number | null])[] = [["Free", null], ["1 : 1", 1], ["4 : 3", 4 / 3], ["3 : 4", 3 / 4], ["16 : 9", 16 / 9], ["9 : 16", 9 / 16]];
/** The least side of a crop, as a share of the picture. */
export const LEAST_SHARE = 0.02;

interface Size {
  w: number;
  h: number;
}

/** Moves a box inside a picture, in pixels of the picture. */
export const moveInside = (box: Box, dx: number, dy: number, { w, h }: Size): Box => ({ ...box, x: Math.min(w - box.w, Math.max(0, box.x + dx)), y: Math.min(h - box.h, Math.max(0, box.y + dy)) });

/** Pulls a side or a corner of a box. The box stays inside the picture, and keeps its shape where `ratio` says so. */
export function pullInside(box: Box, handle: Handle, dx: number, dy: number, size: Size, ratio: number | null): Box {
  const least = Math.min(size.w, size.h) * LEAST_SHARE;
  const [west, north] = [handle.includes("w"), handle.includes("n")];
  if (!ratio) {
    const to = resizeBox(box, handle, dx, dy, least);
    const [left, top] = [Math.max(0, to.x), Math.max(0, to.y)];
    return { x: left, y: top, w: Math.min(size.w, to.x + to.w) - left, h: Math.min(size.h, to.y + to.h) - top };
  }
  const tall = handle === "n" || handle === "s";
  const wide = handle === "e" || handle === "w";
  const grown = [tall ? -Infinity : box.w + (west ? -dx : dx), wide ? -Infinity : (box.h + (north ? -dy : dy)) * ratio];
  // The room from the side or the corner that stays.
  const room = Math.min(west ? box.x + box.w : size.w - box.x, (north ? box.y + box.h : size.h - box.y) * ratio);
  const w = Math.min(room, Math.max(least * Math.max(1, ratio), ...grown));
  const h = w / ratio;
  return { x: west ? box.x + box.w - w : box.x, y: north ? box.y + box.h - h : box.y, w, h };
}

/** The largest box of a shape in the picture, as near to the middle of the old box as it goes. */
export function ratioBox(box: Box, ratio: number, size: Size): Box {
  const w = Math.min(size.w, size.h * ratio);
  const h = w / ratio;
  return moveInside({ x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }, 0, 0, size);
}

export const boxOfCrop = ({ x, y, w, h }: Crop, size: Size): Box => ({ x: x * size.w, y: y * size.h, w: w * size.w, h: h * size.h });
export const cropOfBox = ({ x, y, w, h }: Box, size: Size): Crop => ({ x: x / size.w, y: y / size.h, w: w / size.w, h: h / size.h });
