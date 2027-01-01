import { MAX_DIAGRAM_LINKS, MAX_DIAGRAM_NODES, layOutBoxes, type Direction } from "./diagram-layout.ts";
import type { Placed, Route } from "./diagram-routes.ts";
import type { ShapeName } from "./elements.ts";
import type { ItemPatch } from "./items.ts";

/** The most text and boxes of one diagram. Past them, a person can't read it either. */
export const MAX_DIAGRAM_TEXT = 20_000;
export { MAX_DIAGRAM_LINKS, MAX_DIAGRAM_NODES };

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

/** Turns a flowchart in Mermaid text into boxes and links, with its top left corner at 0, 0 (ADR-0122). */
export function diagramFromText(text: string): Diagram {
  const graph = readGraph(text);
  if ("problem" in graph) return graph;
  const { places, routes, w, h } = layOutBoxes(new Map([...graph.nodes].map(([id, node]) => [id, { ...sizeOf(node), shape: node.shape }])), graph.links, graph.direction);
  const names = new Map([...graph.nodes.keys()].map((id, i) => [id, `box${i}`]));
  const boxes = [...graph.nodes].map(([id, node]): ItemPatch => ({ id: names.get(id), kind: "shape", text: node.text, fill: FILLS[node.shape] ?? "#ffffff", ...(places.get(id) as Placed) }));
  const lines = graph.links.map(({ from, to, text: label, dashed, thick, heads }, i): ItemPatch => {
    const { startSide, endSide } = routes[i] as Route;
    return { kind: "connector", from: names.get(from), to: names.get(to), fromSide: startSide, toSide: endSide, text: label, dashed, strokeWidth: thick ? 4 : 2, startHead: heads[0], endHead: heads[1] };
  });
  return { items: [...boxes, ...lines], w, h };
}
