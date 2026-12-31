import { routeOf, type Placed, type Route } from "./diagram-routes.ts";
import type { ShapeName } from "./elements.ts";
import type { ItemPatch } from "./items.ts";

/** The most text and boxes of one diagram. Past them, a person can't read it either. */
export const MAX_DIAGRAM_TEXT = 20_000;
export const MAX_DIAGRAM_NODES = 200;
export const MAX_DIAGRAM_LINKS = 500;

type Direction = "down" | "up" | "right" | "left";
interface Node {
  id: string;
  text: string;
  shape: ShapeName;
}
interface Link {
  from: string;
  to: string;
  text: string;
  dashed: boolean;
  thick: boolean;
  heads: [string, string];
}
interface Graph {
  direction: Direction;
  nodes: Map<string, Node>;
  links: Link[];
}
/** New objects for `addFacts`, or what stops the text from being a diagram. */
export type Diagram = { items: ItemPatch[]; w: number; h: number } | { problem: string };

const HEADER = /^(?:flowchart|graph)(?:\s+(TB|TD|BT|LR|RL))?$/i;
const DIRECTIONS: Record<string, Direction> = { TB: "down", TD: "down", BT: "up", LR: "right", RL: "left" };
/** Lines that style or group a flowchart. The boxes and links mean the same without them. */
const IGNORED = /^(?:classDef|class|style|linkStyle|click|direction|subgraph)\s|^(?:end|subgraph)$/;
/** A decision and a store stand out from the steps. */
const FILLS: Partial<Record<ShapeName, string>> = { diamond: "#ffe58a", cylinder: "#b5d6ff" };
/** The brackets around the words of a box, longest first. */
const BRACKETS: readonly [string, string, ShapeName][] = [
  ["([", "])", "round"], ["[[", "]]", "rect"], ["[(", ")]", "cylinder"], ["((", "))", "ellipse"], ["{{", "}}", "hexagon"],
  ["[/", "/]", "parallelogram"], ["[", "]", "rect"], ["(", ")", "round"], ["{", "}", "diamond"],
];
const NAME = /^[\p{L}\p{N}_]+(?:[-.][\p{L}\p{N}_]+)*/u;
const ARROW = /^(<?)(?:-\.+->|={2,}>|-{1,}>|→|-{2,}[xo](?=[\s|])|-\.+-|={3,}|-{3,})/;
const WORDED = /^(<?)(--|==|-\.)\s*([^|]+?)\s*(?:-{2,}|={2,}|\.+-)(>?)/;

/** True for text that says it is a flowchart. */
export function isDiagramText(text: string): boolean {
  return HEADER.test(statements(text)[0]?.text ?? "");
}

function statements(text: string): { text: string; line: number }[] {
  return text.split(/\r\n|\r|\n/).flatMap((line, i) =>
    line.replace(/%%.*$/, "").split(";").map((part) => ({ text: part.trim(), line: i + 1 })).filter((part) => part.text !== ""),
  );
}

const words = (text: string): string => text.trim().replace(/^"(.*)"$/s, "$1").replace(/<br\s*\/?>/gi, "\n").trim();

/** Reads boxes and links from one statement, such as `a[Start] --> b & c`. */
class Reader {
  private rest: string;
  private readonly graph: Graph;

  constructor(text: string, graph: Graph) {
    this.rest = text;
    this.graph = graph;
  }

  read(): boolean {
    let before = this.boxes();
    if (!before) return false;
    while (this.rest) {
      const link = this.link();
      const next = link && this.boxes();
      if (!link || !next) return false;
      for (const from of before) for (const to of next) this.graph.links.push({ ...link, from, to });
      before = next;
    }
    return true;
  }

  private take(length: number): void {
    this.rest = this.rest.slice(length).trimStart();
  }

  private boxes(): string[] | undefined {
    const ids: string[] = [];
    for (;;) {
      const id = this.box();
      if (id === undefined) return undefined;
      ids.push(id);
      if (!this.rest.startsWith("&")) return ids;
      this.take(1);
    }
  }

  private box(): string | undefined {
    const id = NAME.exec(this.rest)?.[0];
    if (!id) return undefined;
    this.rest = this.rest.slice(id.length);
    const bracket = BRACKETS.find(([open]) => this.rest.startsWith(open));
    const known = this.graph.nodes.get(id);
    if (!known) this.graph.nodes.set(id, { id, text: id, shape: "rect" });
    if (bracket) {
      const [open, close, shape] = bracket;
      const quoted = this.rest.startsWith('"', open.length) ? this.rest.indexOf('"', open.length + 1) : open.length;
      const end = this.rest.indexOf(close, quoted);
      if (quoted < 0 || end < 0) return undefined;
      this.graph.nodes.set(id, { id, text: words(this.rest.slice(open.length, end)), shape });
      this.rest = this.rest.slice(end + close.length);
    }
    this.take(/^:::[\w-]+/.exec(this.rest)?.[0].length ?? 0);
    return id;
  }

  private link(): Omit<Link, "from" | "to"> | undefined {
    const plain = ARROW.exec(this.rest);
    const match = plain ?? WORDED.exec(this.rest);
    if (!match) return undefined;
    const [line, back] = match as unknown as [string, string];
    this.take(line.length);
    let text = plain ? "" : words(match[3] as string);
    const label = /^\|([^|]*)\|/.exec(this.rest);
    if (label) {
      text = words(label[1] as string);
      this.take(label[0].length);
    }
    const head = { ">": "arrow", "→": "arrow", x: "bar", o: "circle" }[line.at(-1) as string] ?? "none";
    return { text, dashed: /^<?-\./.test(line), thick: /^<?==/.test(line), heads: [back ? "arrow" : "none", head] };
  }
}

function readGraph(text: string): Graph | { problem: string } {
  if (text.length > MAX_DIAGRAM_TEXT) return { problem: `a diagram holds at most ${MAX_DIAGRAM_TEXT} characters` };
  const lines = statements(text);
  const header = HEADER.exec(lines[0]?.text ?? "");
  const graph: Graph = { direction: DIRECTIONS[(header?.[1] ?? "TD").toUpperCase()] as Direction, nodes: new Map(), links: [] };
  for (const { text: statement, line } of header ? lines.slice(1) : lines) {
    if (IGNORED.test(statement)) continue;
    if (!new Reader(statement, graph).read()) return { problem: `line ${line} is not a box or a link` };
    if (graph.nodes.size > MAX_DIAGRAM_NODES || graph.links.length > MAX_DIAGRAM_LINKS) {
      return { problem: `a diagram holds at most ${MAX_DIAGRAM_NODES} boxes and ${MAX_DIAGRAM_LINKS} links` };
    }
  }
  return graph.nodes.size ? graph : { problem: "the text holds no box" };
}

const LETTER = 8.5;
const LINE = 22;
const GAP_ACROSS = 48;
const GAP_ALONG = 84;
const SWEEPS = 8;

function sizeOf({ text, shape }: Node): { w: number; h: number } {
  const lines = text.split("\n");
  const longest = Math.max(...lines.map((line) => line.length)) * LETTER;
  const width = Math.min(240, Math.max(96, longest));
  const rows = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * LETTER) / width)), 0);
  // A slanted outline leaves less room for words.
  const [wide, high] = shape === "diamond" ? [1.6, 1.7] : shape === "ellipse" || shape === "hexagon" || shape === "parallelogram" ? [1.35, 1.25] : [1, 1];
  const round = (value: number) => Math.ceil(value / 20) * 20;
  return { w: round((width + 32) * wide), h: round((rows * LINE + 32) * high) };
}

/** A box in a layer, or the place where a long link passes through one. */
interface Slot {
  id: string;
  across: number;
  along: number;
  at: number;
  near: Slot[];
}

/** The links that go forward, once a link that closes a circle runs the other way. */
function forward(nodes: Iterable<string>, links: readonly Link[]): [string, string][] {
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

function layersOf(graph: Graph, sizes: ReadonlyMap<string, { w: number; h: number }>, flat: boolean): Slot[][] {
  const edges = forward(graph.nodes.keys(), graph.links);
  const ranks = ranksOf(graph.nodes.keys(), edges);
  const layers: Slot[][] = Array.from({ length: Math.max(...ranks.values()) + 1 }, () => []);
  const put = (rank: number, id: string, across: number, along: number): Slot => {
    const slot = { id, across, along, at: 0, near: [] };
    (layers[rank] as Slot[]).push(slot);
    return slot;
  };
  const slots = new Map([...graph.nodes.keys()].map((id) => {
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
  // Neighbours pull each layer into an order with few crossings, first by place in the row and then by distance.
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (const layer of sweep % 2 ? [...layers].reverse() : layers) {
      const pull = new Map(layer.map((slot) => [slot, slot.near.length ? mean(slot.near.map(({ at }) => at)) : slot.at]));
      layer.sort((a, b) => (pull.get(a) as number) - (pull.get(b) as number));
      layer.forEach((slot, i) => (slot.at = i - layer.length / 2));
    }
  }
  for (let sweep = 0; sweep < SWEEPS; sweep++) for (const layer of sweep % 2 ? [...layers].reverse() : layers) settle(layer);
  return layers;
}

/** Turns a flowchart in Mermaid text into boxes and links, with its top left corner at 0, 0 (ADR-0122). */
export function diagramFromText(text: string): Diagram {
  const graph = readGraph(text);
  if ("problem" in graph) return graph;
  const { direction } = graph;
  const flat = direction === "right" || direction === "left";
  const sizes = new Map([...graph.nodes].map(([id, node]) => [id, sizeOf(node)]));
  const layers = layersOf(graph, sizes, flat);
  const left = Math.min(...layers.flat().map((slot) => slot.at - slot.across / 2));
  const across = Math.max(...layers.flat().map((slot) => slot.at + slot.across / 2)) - left;
  const depths = layers.map((layer) => Math.max(...layer.map((slot) => slot.along)));
  const along = depths.reduce((sum, depth) => sum + depth + GAP_ALONG, -GAP_ALONG);
  const names = new Map([...graph.nodes.keys()].map((id, i) => [id, `box${i}`]));
  const placed = new Map<string, Placed>();
  const boxes: ItemPatch[] = [];
  let edge = 0;
  layers.forEach((layer, rank) => {
    const depth = depths[rank] as number;
    for (const slot of layer) {
      const node = graph.nodes.get(slot.id);
      if (!node) continue;
      const { w, h } = sizes.get(slot.id) as { w: number; h: number };
      const start = edge + (depth - slot.along) / 2;
      const main = direction === "up" || direction === "left" ? along - start - slot.along : start;
      const cross = slot.at - slot.across / 2 - left;
      const place = { shape: node.shape, x: Math.round(flat ? main : cross), y: Math.round(flat ? cross : main), w, h };
      placed.set(slot.id, place);
      boxes.push({ id: names.get(slot.id), kind: "shape", text: node.text, fill: FILLS[node.shape] ?? "#ffffff", ...place });
    }
    edge += depth + GAP_ALONG;
  });
  const usual = ({ down: ["bottom", "top"], up: ["top", "bottom"], right: ["right", "left"], left: ["left", "right"] } as const)[direction];
  const all = [...placed.values()];
  const routes: Route[] = [];
  const lines = graph.links.map(({ from, to, text: label, dashed, thick, heads }): ItemPatch => {
    const route = routeOf(placed.get(from) as Placed, placed.get(to) as Placed, usual, all, routes);
    routes.push(route);
    return { kind: "connector", from: names.get(from), to: names.get(to), fromSide: route.startSide, toSide: route.endSide, text: label, dashed, strokeWidth: thick ? 4 : 2, startHead: heads[0], endHead: heads[1] };
  });
  return { items: [...boxes, ...lines], w: Math.round(flat ? along : across), h: Math.round(flat ? across : along) };
}
