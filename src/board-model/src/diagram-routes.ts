import { anchorOf, connectorPoints, type Point, type Rect, type Side } from "./connect.ts";
import type { ShapeName } from "./elements.ts";

const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];
const HIT_COST = 10_000;
/** What a link pays to leave the direction of the diagram. */
const TURN_COST = 200;
/** What each pixel costs where a link lies on another one. */
const SHARED_COST = 6;
/** Two lines closer than this look like one. */
const NEAR = 3;

export type Placed = Rect & { shape: ShapeName };
type Step = readonly [Point, Point];
export interface Route {
  from: Placed;
  to: Placed;
  startSide: Side;
  endSide: Side;
  steps: readonly Step[];
}

/** True when a line along one axis runs through the inside of a box. */
function hits([a, b]: Step, box: Rect, margin: number): boolean {
  return (
    Math.min(a.x, b.x) < box.x + box.w - margin && Math.max(a.x, b.x) > box.x + margin &&
    Math.min(a.y, b.y) < box.y + box.h - margin && Math.max(a.y, b.y) > box.y + margin
  );
}

/** How far two lines along the same axis lie on each other. */
function shared([a, b]: Step, [c, d]: Step): number {
  const upright = a.x === b.x;
  if (upright !== (c.x === d.x)) return 0;
  const [p, q] = upright ? (["x", "y"] as const) : (["y", "x"] as const);
  if (Math.abs(a[p] - c[p]) >= NEAR) return 0;
  return Math.max(0, Math.min(Math.max(a[q], b[q]), Math.max(c[q], d[q])) - Math.max(Math.min(a[q], b[q]), Math.min(c[q], d[q])));
}

/** Every way to join two boxes with a line of right angles, with its length and its turn as the cost. Cheap ones come first. */
function waysOf(from: Placed, to: Placed, usual: readonly [Side, Side]): (Route & { cost: number })[] {
  const ways = SIDES.flatMap((startSide) =>
    SIDES.filter((endSide) => from !== to || startSide !== endSide).map((endSide) => {
      const [start, end] = [anchorOf(from, startSide), anchorOf(to, endSide)];
      const line = connectorPoints({ route: "elbow", startX: start.x, startY: start.y, startSide, endX: end.x, endY: end.y, endSide });
      const steps = line.slice(1).map((point, i): Step => [line[i] as Point, point]);
      const length = steps.reduce((sum, [a, b]) => sum + Math.abs(b.x - a.x) + Math.abs(b.y - a.y), 0);
      return { from, to, startSide, endSide, steps, cost: length + (startSide === usual[0] && endSide === usual[1] ? 0 : TURN_COST) };
    }),
  );
  return ways.sort((a, b) => a.cost - b.cost);
}

/** Picks a short line, through few boxes, and off the links before it. It favours the direction of the diagram. */
export function routeOf(from: Placed, to: Placed, usual: readonly [Side, Side], boxes: readonly Placed[], before: readonly Route[]): Route {
  let best: Route | undefined;
  let least = Number.POSITIVE_INFINITY;
  for (const way of waysOf(from, to, usual)) {
    let { cost } = way;
    if (cost >= least) break;
    for (const box of boxes) {
      // The slanted ends of a parallelogram and the neck of a person let a line start inside its own box.
      const inside = box !== from && box !== to ? 0 : box.shape === "parallelogram" ? 0.1 : box.shape === "person" ? 0.45 : 0;
      const margin = box.w * inside + 2;
      for (const step of way.steps) if (hits(step, box, margin)) cost += HIT_COST;
    }
    for (const other of before) {
      if (cost >= least) break;
      // Links that leave or enter a box together may share their way.
      if ((other.from === from && other.startSide === way.startSide) || (other.to === to && other.endSide === way.endSide)) continue;
      for (const step of way.steps) for (const taken of other.steps) cost += SHARED_COST * shared(step, taken);
    }
    if (cost < least) [least, best] = [cost, way];
  }
  return best as Route;
}
