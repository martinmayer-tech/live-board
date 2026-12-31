import { connectorPoints, middleOf, type BoardItem, type BoxItem, type ConnectorItem, type ElementOf } from "board-model";
import type { Point } from "./camera.ts";
import { insidePolygon, overlaps, segmentDistance, segmentMeets, type Box } from "./geometry.ts";
import { shapeOutline } from "./shape-path.ts";

// Where each kind of item is on the board, apart from how it draws (ADR-0113).

export const isBox = (item: BoardItem): item is BoxItem => item.kind !== "connector";

export type FrameItem = ElementOf<"frame">;
/** The name of a frame sits above its top edge, in world units. */
export const FRAME_TITLE = { height: 28, fontSize: 16 };

export function frameTitleBox({ x, y, w }: Box): Box {
  return { x, y: y - FRAME_TITLE.height, w, h: FRAME_TITLE.height };
}

/** A press takes a frame by its name or its edge, so the board inside it stays free to press. */
function hitFrame(frame: FrameItem, at: Point, reach: number): boolean {
  const title = frameTitleBox(frame);
  const named = Math.min(title.w, (frame.text.length + 2) * FRAME_TITLE.fontSize * 0.6);
  if (at.y >= title.y && at.y <= frame.y && at.x >= frame.x && at.x <= frame.x + named) return true;
  const outer = { x: frame.x - reach, y: frame.y - reach, w: frame.w + 2 * reach, h: frame.h + 2 * reach };
  const inner = { x: frame.x + reach, y: frame.y + reach, w: frame.w - 2 * reach, h: frame.h - 2 * reach };
  return holds(outer, { ...at, w: 0, h: 0 }) && !holds(inner, { ...at, w: 0, h: 0 });
}

/** True when `inner` lies wholly inside `outer`. */
const holds = (outer: Box, inner: Box): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

/** The given items, plus everything that lies inside a frame among them (ADR-0115). */
export function withContents(items: readonly BoardItem[], chosen: readonly BoardItem[]): BoardItem[] {
  const frames = chosen.filter((item) => item.kind === "frame");
  if (frames.length === 0) return [...chosen];
  const ids = new Set(chosen.map((item) => item.id));
  return items.filter((item) => ids.has(item.id) || frames.some((frame) => holds(frame, item)));
}

const legs = (item: ConnectorItem): [Point, Point][] => {
  const points = connectorPoints(item);
  return points.slice(1).map((point, i) => [points[i] as Point, point]);
};

function hitConnector(item: ConnectorItem, at: Point, reach: number): boolean {
  if (item.text) {
    // Half the width that short text takes. A press beside a long label still finds the line.
    const middle = middleOf(connectorPoints(item));
    if (Math.abs(at.x - middle.x) <= Math.min(80, item.text.length * item.fontSize * 0.3) && Math.abs(at.y - middle.y) <= item.fontSize) return true;
  }
  return legs(item).some(([a, b]) => segmentDistance(at, a, b) <= item.strokeWidth / 2 + reach);
}

/** True when the world point is on the item. `reach` widens thin items, in world units. */
export function hitItem(item: BoardItem, at: Point, reach = 0): boolean {
  if (item.kind === "connector") return hitConnector(item, at, reach);
  if (item.kind === "frame") return hitFrame(item, at, reach);
  if (!overlaps(item, { x: at.x - reach, y: at.y - reach, w: 2 * reach, h: 2 * reach })) return false;
  if (item.kind !== "shape") return true;
  return insidePolygon(shapeOutline(item.shape, item.w, item.h), { x: at.x - item.x, y: at.y - item.y });
}

/** The topmost item at a world point. Later items draw on top. */
export function itemAt<T extends BoardItem>(items: readonly T[], at: Point, reach = 0): T | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item && hitItem(item, at, reach)) return item;
  }
  return undefined;
}

/** The items that a selection box touches. It must hold a whole frame, so a box drawn inside one picks the contents. */
export function itemsIn(items: readonly BoardItem[], box: Box): BoardItem[] {
  return items.filter((item) => (item.kind === "frame" ? holds(box, item) : overlaps(item, box)) && (item.kind !== "connector" || legs(item).some(([a, b]) => segmentMeets(a, b, box))));
}
