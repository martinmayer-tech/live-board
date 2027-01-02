import type { Side } from "./connect.ts";
import { routeOf, type Placed, type Route } from "./diagram-routes.ts";

/** Past these, a person can't follow the lines, and the search for good ways gets slow. */
export const MAX_DIAGRAM_NODES = 200;
export const MAX_DIAGRAM_LINKS = 500;

export type Direction = "down" | "up" | "right" | "left";
/** A link between two boxes, by their ids. */
export interface Joint {
  from: string;
  to: string;
}

const GAP_ACROSS = 48;
const GAP_ALONG = 84;
const SWEEPS = 8;

/** A box in a layer, or the place where a long link passes through one. */
interface Slot {
  id: string;
  across: number;
  along: number;
  at: number;
  near: Slot[];
}

/** The links that go forward, once a link that closes a circle runs the other way. */
function forward(nodes: Iterable<string>, links: readonly Joint[]): [string, string][] {
  const next = new Map<string, string[]>();
  for (const { from, to } of links) next.set(from, [...(next.get(from) ?? []), to]);
  const state = new Map<string, "open" | "done">();
  const edges: [string, string][] = [];
  for (const start of nodes) {
    if (state.has(start)) continue;
    const stack = [{ id: start, rest: [...(next.get(start) ?? [])] }];
    state.set(start, "open");
    for (let top = stack.at(-1); top; top = stack.at(-1)) {
      const to = top.rest.shift();
      if (to === undefined) {
        state.set(top.id, "done");
        stack.pop();
        continue;
      }
      if (to === top.id) continue;
      edges.push(state.get(to) === "open" ? [to, top.id] : [top.id, to]);
      if (state.has(to)) continue;
      state.set(to, "open");
      stack.push({ id: to, rest: [...(next.get(to) ?? [])] });
    }
  }
  return edges;
}

/** The layer of each box: one past the last box that leads to it. */
function ranksOf(nodes: Iterable<string>, edges: readonly [string, string][]): Map<string, number> {
  const ranks = new Map([...nodes].map((id) => [id, 0]));
  const waits = new Map<string, number>();
  const out = new Map<string, string[]>();
  for (const [from, to] of edges) {
    waits.set(to, (waits.get(to) ?? 0) + 1);
    out.set(from, [...(out.get(from) ?? []), to]);
  }
  const ready = [...ranks.keys()].filter((id) => !waits.has(id));
  for (const id of ready) {
    for (const to of out.get(id) ?? []) {
      ranks.set(to, Math.max(ranks.get(to) as number, (ranks.get(id) as number) + 1));
      const left = (waits.get(to) as number) - 1;
      waits.set(to, left);
      if (left === 0) ready.push(to);
    }
  }
  return ranks;
}

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Puts the slots of a layer near their neighbours, in order, and never on top of each other. */
function settle(layer: readonly Slot[]): void {
  const wanted = layer.map((slot) => (slot.near.length ? mean(slot.near.map(({ at }) => at)) : slot.at));
  let edge = Number.NEGATIVE_INFINITY;
  layer.forEach((slot, i) => {
    slot.at = Math.max(wanted[i] as number, edge + slot.across / 2);
    edge = slot.at + slot.across / 2 + GAP_ACROSS;
  });
  const shift = mean(layer.map((slot, i) => (wanted[i] as number) - slot.at));
  for (const slot of layer) slot.at += shift;
}

function layersOf(sizes: ReadonlyMap<string, { w: number; h: number }>, links: readonly Joint[], flat: boolean, ordered: boolean): Slot[][] {
  const edges = forward(sizes.keys(), links);
  const ranks = ranksOf(sizes.keys(), edges);
  const layers: Slot[][] = Array.from({ length: Math.max(...ranks.values()) + 1 }, () => []);
  const put = (rank: number, id: string, across: number, along: number): Slot => {
    const slot = { id, across, along, at: 0, near: [] };
    (layers[rank] as Slot[]).push(slot);
    return slot;
  };
  const slots = new Map([...sizes.keys()].map((id) => {
    const { w, h } = sizes.get(id) as { w: number; h: number };
    return [id, put(ranks.get(id) as number, id, flat ? h : w, flat ? w : h)];
  }));
  for (const [from, to] of edges) {
    let last = slots.get(from) as Slot;
    for (let rank = (ranks.get(from) as number) + 1; rank <= (ranks.get(to) as number); rank++) {
      const slot = rank === ranks.get(to) ? (slots.get(to) as Slot) : put(rank, "", 8, 0);
      last.near.push(slot);
      slot.near.push(last);
      last = slot;
    }
  }
  for (const layer of layers) layer.forEach((slot, i) => (slot.at = i));
  // Neighbours pull each layer into an order with few crossings, first by place in the row and then by distance. A tree keeps its own order.
  for (let sweep = 0; sweep < (ordered ? 0 : SWEEPS); sweep++) {
    for (const layer of sweep % 2 ? [...layers].reverse() : layers) {
      const pull = new Map(layer.map((slot) => [slot, slot.near.length ? mean(slot.near.map(({ at }) => at)) : slot.at]));
      layer.sort((a, b) => (pull.get(a) as number) - (pull.get(b) as number));
      layer.forEach((slot, i) => (slot.at = i - layer.length / 2));
    }
  }
  for (let sweep = 0; sweep < SWEEPS; sweep++) for (const layer of sweep % 2 ? [...layers].reverse() : layers) settle(layer);
  return layers;
}

/** The sides that a link leaves and enters when it follows the direction. */
const USUAL: Readonly<Record<Direction, readonly [Side, Side]>> = { down: ["bottom", "top"], up: ["top", "bottom"], right: ["right", "left"], left: ["left", "right"] };

/** Places boxes in layers along the direction of their links, with the top left corner of them all at 0, 0 (ADR-0122). Very large graphs get no routes. */
export function layOutBoxes(boxes: ReadonlyMap<string, Omit<Placed, "x" | "y">>, links: readonly Joint[], direction: Direction, ordered = false): { places: Map<string, Placed>; routes: Route[]; w: number; h: number } {
  const flat = direction === "right" || direction === "left";
  const layers = layersOf(boxes, links, flat, ordered);
  const left = Math.min(...layers.flat().map((slot) => slot.at - slot.across / 2));
  const across = Math.max(...layers.flat().map((slot) => slot.at + slot.across / 2)) - left;
  const depths = layers.map((layer) => Math.max(...layer.map((slot) => slot.along)));
  const along = depths.reduce((sum, depth) => sum + depth + GAP_ALONG, -GAP_ALONG);
  const places = new Map<string, Placed>();
  let edge = 0;
  layers.forEach((layer, rank) => {
    const depth = depths[rank] as number;
    for (const slot of layer) {
      const box = boxes.get(slot.id);
      if (!box) continue;
      const start = edge + (depth - slot.along) / 2;
      const main = direction === "up" || direction === "left" ? along - start - slot.along : start;
      const cross = slot.at - slot.across / 2 - left;
      places.set(slot.id, { shape: box.shape, x: Math.round(flat ? main : cross), y: Math.round(flat ? cross : main), w: box.w, h: box.h });
    }
    edge += depth + GAP_ALONG;
  });
  const all = [...places.values()];
  const routes: Route[] = [];
  const fits = boxes.size <= MAX_DIAGRAM_NODES && links.length <= MAX_DIAGRAM_LINKS;
  for (const { from, to } of fits ? links : []) routes.push(routeOf(places.get(from) as Placed, places.get(to) as Placed, USUAL[direction], all, routes));
  return { places, routes, w: Math.round(flat ? along : across), h: Math.round(flat ? across : along) };
}
