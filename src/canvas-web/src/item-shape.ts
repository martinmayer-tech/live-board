import { connectorPoints, middleOf, type BoardItem, type BoxItem, type ConnectorItem } from "board-model";
import type { Point } from "./camera.ts";
import { insidePolygon, overlaps, segmentDistance, segmentMeets, type Box } from "./geometry.ts";
import { shapeOutline } from "./shape-path.ts";

// Where each kind of item is on the board, apart from how it draws (ADR-0113).

export const isBox = (item: BoardItem): item is BoxItem => item.kind !== "connector";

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
  return items.filter((item) => overlaps(item, box) && (item.kind !== "connector" || legs(item).some(([a, b]) => segmentMeets(a, b, box))));
}
