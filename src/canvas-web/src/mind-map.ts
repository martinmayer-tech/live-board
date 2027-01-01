import { sideToward, type Joint, type Side } from "board-model";
import { centreOf, type Box, type Boxed } from "./geometry.ts";

/** Pure rules for branches: who belongs to whom, and where each box goes (ADR-0138). */
export const BRANCH_GAP = 80;
export const TWIG_GAP = 24;
/** Branches to the right of the middle before the left side gets its first one. */
const FIRST_SIDE = 4;

export const OPPOSITE: Readonly<Record<Side, Side>> = { left: "right", right: "left", top: "bottom", bottom: "top" };
export const isAcross = (side: Side): boolean => side === "left" || side === "right";

/** Every box that links join to one of `ids`, by any way, with those boxes themselves. */
export function joinedTo(ids: Iterable<string>, links: readonly Joint[]): Set<string> {
  const near = neighbours(links);
  const found = new Set(ids);
  for (const id of found) for (const other of near.get(id) ?? []) found.add(other);
  return found;
}

function neighbours(links: readonly Joint[]): Map<string, string[]> {
  const near = new Map<string, string[]>();
  const add = (from: string, to: string) => near.set(from, [...(near.get(from) ?? []), to]);
  for (const { from, to } of links) {
    add(from, to);
    add(to, from);
  }
  return near;
}

/** The middle of a mind map: the one box that no link leads to, or else `wish`, or else the box with the most links. */
export function rootOf(ids: readonly string[], links: readonly Joint[], wish?: string): string | undefined {
  const led = new Set(links.map(({ to }) => to));
  const [first, more] = ids.filter((id) => !led.has(id));
  if (first !== undefined && more === undefined) return first;
  if (wish !== undefined) return wish;
  const near = neighbours(links);
  const count = (id: string) => near.get(id)?.length ?? 0;
  return ids.reduce<string | undefined>((best, id) => (best === undefined || count(id) > count(best) ? id : best), undefined);
}

export interface MindMap {
  /** The box that each other box hangs on. */
  parents: Map<string, string>;
  /** The side of its parent that a box hangs on. */
  sides: Map<string, Side>;
  /** The top left corner of each box. */
  places: Map<string, { x: number; y: number }>;
}

/** Lays boxes out as branches around `root`, which stays where it is. With `spread`, the branches start anew on both sides. */
export function mapLayout(boxes: readonly Boxed[], links: readonly Joint[], root: string, spread = false): MindMap {
  const byId = new Map(boxes.map((box) => [box.id, box]));
  const near = neighbours(links);
  const parents = new Map<string, string>();
  const sides = new Map<string, Side>();
  const children = new Map<string, Boxed[]>();
  const order = [byId.get(root) as Boxed];
  for (const box of order) {
    const found = new Set(near.get(box.id)?.filter((id) => id !== root && byId.has(id) && !parents.has(id)));
    const own = [...found].map((id) => byId.get(id) as Boxed);
    const side = sides.get(box.id);
    for (const child of own) {
      parents.set(child.id, box.id);
      sides.set(child.id, side ?? sideToward(box, child));
    }
    // The boxes keep the order that they have on the board.
    own.sort((a, b) => (isAcross(sides.get(a.id) as Side) ? centreOf(a).y - centreOf(b).y || a.x - b.x : centreOf(a).x - centreOf(b).x || a.y - b.y));
    if (spread && !side) {
      const both = own.some((child) => sides.get(child.id) === "left") && own.some((child) => sides.get(child.id) === "right");
      const right = own.length > FIRST_SIDE ? Math.ceil(own.length / 2) : own.length;
      own.forEach((child, i) => {
        if (!both || !isAcross(sides.get(child.id) as Side)) sides.set(child.id, i < right ? "right" : "left");
      });
    }
    children.set(box.id, own);
    order.push(...own);
  }

  const breadth = (box: Box, side: Side) => (isAcross(side) ? box.h : box.w);
  const spans = new Map<string, number>();
  const total = (group: readonly Boxed[]) => group.reduce((sum, child) => sum + (spans.get(child.id) as number) + TWIG_GAP, -TWIG_GAP);
  for (const box of order.slice(1).reverse()) {
    spans.set(box.id, Math.max(breadth(box, sides.get(box.id) as Side), total(children.get(box.id) as Boxed[])));
  }
  const places = new Map([[root, { x: order[0]?.x as number, y: order[0]?.y as number }]]);
  for (const box of order) {
    const parent = { ...box, ...(places.get(box.id) as { x: number; y: number }) };
    for (const side of new Set((children.get(box.id) as Boxed[]).map((child) => sides.get(child.id) as Side))) {
      const group = (children.get(box.id) as Boxed[]).filter((child) => sides.get(child.id) === side);
      const middle = centreOf(parent);
      let edge = (isAcross(side) ? middle.y : middle.x) - total(group) / 2;
      for (const child of group) {
        const span = spans.get(child.id) as number;
        const start = edge + (span - breadth(child, side)) / 2;
        places.set(child.id, besideOf(parent, child, side, start));
        edge += span + TWIG_GAP;
      }
    }
  }
  return { parents, sides, places };
}

/** The corner of a box that hangs on one side of another, `start` along that side. */
export function besideOf(parent: Box, child: Pick<Box, "w" | "h">, side: Side, start: number): { x: number; y: number } {
  const at = Math.round(start);
  if (side === "right") return { x: parent.x + parent.w + BRANCH_GAP, y: at };
  if (side === "left") return { x: parent.x - BRANCH_GAP - child.w, y: at };
  if (side === "bottom") return { x: at, y: parent.y + parent.h + BRANCH_GAP };
  return { x: at, y: parent.y - BRANCH_GAP - child.h };
}

/** True while each box is where the layout puts it, so a new branch may move them. */
export function isLaidOut(boxes: readonly Boxed[], { places }: MindMap): boolean {
  return boxes.every((box) => {
    const place = places.get(box.id);
    return place !== undefined && Math.abs(place.x - box.x) <= 1 && Math.abs(place.y - box.y) <= 1;
  });
}

/** The side for the next branch: with its siblings, onward from the middle, or on the side of the middle that has room. */
export function nextSide(taken: readonly Side[], own: Side | undefined): Side {
  if (own) return own;
  const count = (side: Side) => taken.filter((other) => other === side).length;
  const last = taken.at(-1);
  if (last && !isAcross(last) && taken.every((side) => side === last)) return last;
  return count("right") < FIRST_SIDE || count("right") <= count("left") ? "right" : "left";
}
