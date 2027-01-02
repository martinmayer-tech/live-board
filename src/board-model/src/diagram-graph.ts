import { MAX_DIAGRAM_LINKS, MAX_DIAGRAM_NODES, layOutBoxes, type Direction } from "./diagram-layout.ts";
import type { Placed, Route } from "./diagram-routes.ts";
import type { LineHead, RouteName, ShapeName } from "./elements.ts";
import type { ItemPatch } from "./items.ts";

/** One box of a diagram, whatever language it came from. */
export interface Node {
  id: string;
  text: string;
  shape: ShapeName;
  fill?: string;
  /** A size that its words don't decide, such as that of a start point. */
  size?: { w: number; h: number };
  /** True for a box that holds others. It shows only when a link names it. */
  group?: boolean;
}
export interface Link {
  from: string;
  to: string;
  text: string;
  dashed: boolean;
  thick: boolean;
  heads: [LineHead, LineHead];
}
export interface Graph {
  direction: Direction;
  nodes: Map<string, Node>;
  links: Link[];
  route?: RouteName;
  /** True where the order of the text is the order on the board. */
  ordered?: boolean;
}
/** New objects for `addFacts`, or what stops the text from being a diagram. */
export type Diagram = { items: ItemPatch[]; w: number; h: number } | { problem: string };
export type Problem = { problem: string };

export const newGraph = (direction: Direction = "down"): Graph => ({ direction, nodes: new Map(), links: [] });

/** The box with this id, which comes into being when a link names it first. */
export function nodeOf(graph: Graph, id: string, shape: ShapeName = "rect", text = id): Node {
  const known = graph.nodes.get(id);
  if (known) return known;
  const node: Node = { id, text, shape };
  graph.nodes.set(id, node);
  return node;
}

/** What is wrong with the size of a graph, if anything. */
export function sizeProblem({ nodes, links }: Graph): Problem | undefined {
  return nodes.size > MAX_DIAGRAM_NODES || links.length > MAX_DIAGRAM_LINKS ? { problem: `a diagram holds at most ${MAX_DIAGRAM_NODES} boxes and ${MAX_DIAGRAM_LINKS} links` } : undefined;
}

/** A decision and a store stand out from the steps. */
const FILLS: Partial<Record<ShapeName, string>> = { diamond: "#ffe58a", cylinder: "#b5d6ff", noteCorner: "#fff3b0", person: "#d9c2ff" };
const LETTER = 8.5;
const LINE = 22;
const roundUp = (value: number) => Math.ceil(value / 20) * 20;

/** Room for words of 16 px in a box, in whole steps of 20. */
export function sizeOfWords(text: string, [wide, high]: readonly [number, number] = [1, 1], most = 240): { w: number; h: number } {
  const lines = text.split("\n");
  const width = Math.min(most, Math.max(96, Math.max(...lines.map((line) => line.length)) * LETTER));
  const rows = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * LETTER) / width)), 0);
  return { w: roundUp((width + 32) * wide), h: roundUp((rows * LINE + 32) * high) };
}

function sizeOf({ text, shape, size }: Node): { w: number; h: number } {
  if (size) return size;
  if (shape === "classBox") return sizeOfWords(text, [1, 1], 420);
  // A slanted outline leaves less room for words.
  return sizeOfWords(text, shape === "diamond" ? [1.6, 1.7] : shape === "ellipse" || shape === "hexagon" || shape === "parallelogram" || shape === "cloud" ? [1.35, 1.25] : [1, 1]);
}

/** Places the boxes of a graph, and gives them and their links as objects, with the top left corner at 0, 0 (ADR-0122). */
export function drawGraph(graph: Graph): Diagram {
  if (graph.nodes.size === 0) return { problem: "the text holds no box" };
  const { places, routes, w, h } = layOutBoxes(new Map([...graph.nodes].map(([id, node]) => [id, { ...sizeOf(node), shape: node.shape }])), graph.links, graph.direction, graph.ordered);
  const names = new Map([...graph.nodes.keys()].map((id, i) => [id, `box${i}`]));
  const boxes = [...graph.nodes].map(([id, node]): ItemPatch => ({ id: names.get(id), kind: "shape", text: node.text, fill: node.fill ?? FILLS[node.shape] ?? "#ffffff", ...(places.get(id) as Placed) }));
  const lines = graph.links.map(({ from, to, text: label, dashed, thick, heads }, i): ItemPatch => {
    const { startSide, endSide } = routes[i] as Route;
    return {
      kind: "connector", from: names.get(from), to: names.get(to), fromSide: startSide, toSide: endSide, text: label, dashed, strokeWidth: thick ? 4 : 2, startHead: heads[0], endHead: heads[1],
      ...(graph.route ? { route: graph.route } : {}),
    };
  });
  return { items: [...boxes, ...lines], w, h };
}
