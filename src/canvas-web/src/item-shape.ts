import type { BoardItem } from "board-model";
import type { Point } from "./camera.ts";
import { insidePolygon, overlaps, type Box } from "./geometry.ts";
import { shapeOutline } from "./shape-path.ts";

// Where each kind of item is on the board, apart from how it draws (ADR-0113).

/** True when the world point is on the item. `reach` widens thin items, in world units. */
export function hitItem(item: BoardItem, at: Point, reach = 0): boolean {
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

/** The items that a selection box touches. */
export function itemsIn(items: readonly BoardItem[], box: Box): BoardItem[] {
  return items.filter((item) => overlaps(item, box));
}
