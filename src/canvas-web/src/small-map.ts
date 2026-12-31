import { NO_PAINT, type BoardItem } from "board-model";
import type { Point } from "./camera.ts";
import type { Peer } from "./cursors.ts";
import { unionOf, type Box } from "./geometry.ts";

export const MAP_SIZE = { w: 208, h: 140 } as const;
const MARGIN = 8;
/** An object smaller than this would vanish from the map. */
const MIN_MARK = 1.5;
const GREY = "#9aa0a8";

/** How the board lies on the map. `x` and `y` name the place of the board at the corner of the map. */
export interface MapScale {
  x: number;
  y: number;
  scale: number;
}

/** Fits all objects and the view of the person on the map. */
export function mapScale(items: readonly BoardItem[], view: Box): MapScale {
  const all = unionOf([...items, view]) ?? view;
  const scale = Math.min((MAP_SIZE.w - 2 * MARGIN) / Math.max(1, all.w), (MAP_SIZE.h - 2 * MARGIN) / Math.max(1, all.h));
  return { x: all.x + all.w / 2 - MAP_SIZE.w / 2 / scale, y: all.y + all.h / 2 - MAP_SIZE.h / 2 / scale, scale };
}

export const onBoard = ({ x, y, scale }: MapScale, at: Point): Point => ({ x: at.x / scale + x, y: at.y / scale + y });

/** The colour of an object on the map. An object without a ground shows its line. */
export function markColour(item: BoardItem): string {
  if (item.kind === "note") return item.colour;
  if ("fill" in item && item.fill !== NO_PAINT) return item.fill;
  if ("stroke" in item && item.stroke !== NO_PAINT) return item.stroke;
  return GREY;
}

type Pen = Pick<CanvasRenderingContext2D, "setTransform" | "clearRect" | "fillRect" | "strokeRect" | "beginPath" | "arc" | "fill" | "fillStyle" | "strokeStyle" | "lineWidth" | "globalAlpha">;

/** Draws the objects from back to front, then the people, then the view. */
export function drawMap(pen: Pen, ratio: number, items: readonly BoardItem[], view: Box, peers: Iterable<Peer>, map = mapScale(items, view)): void {
  const place = (box: Box) => [(box.x - map.x) * map.scale, (box.y - map.y) * map.scale, box.w * map.scale, box.h * map.scale] as const;
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  pen.clearRect(0, 0, MAP_SIZE.w, MAP_SIZE.h);
  for (const item of items) {
    const [x, y, w, h] = place(item);
    pen.globalAlpha = item.kind === "connector" ? 0.35 : 1;
    pen.fillStyle = markColour(item);
    // The box of a connector covers more than its line, so the line of the box stands for it.
    if (item.kind === "connector") {
      pen.strokeStyle = markColour(item);
      pen.lineWidth = 0.5;
      pen.strokeRect(x, y, w, h);
    } else pen.fillRect(x, y, Math.max(MIN_MARK, w), Math.max(MIN_MARK, h));
  }
  pen.globalAlpha = 1;
  for (const { cursor, colour } of peers) {
    if (!cursor) continue;
    const [x, y] = place({ ...cursor, w: 0, h: 0 });
    pen.fillStyle = colour;
    pen.beginPath();
    pen.arc(x, y, 3, 0, 2 * Math.PI);
    pen.fill();
  }
  const [x, y, w, h] = place(view);
  pen.strokeStyle = "#2f5bd3";
  pen.lineWidth = 1.5;
  pen.strokeRect(x, y, w, h);
}

const MAP_KEY = "live-board:small-map";
type Keeper = Pick<Storage, "getItem" | "setItem">;

/** True when the person left the map open. A browser that refuses storage starts without it. */
export function mapWasOpen(open: () => Keeper): boolean {
  try {
    return open().getItem(MAP_KEY) === "open";
  } catch {
    return false;
  }
}

export function keepMap(open: () => Keeper, shown: boolean): void {
  try {
    open().setItem(MAP_KEY, shown ? "open" : "closed");
  } catch {
    // The map then starts closed the next time.
  }
}
