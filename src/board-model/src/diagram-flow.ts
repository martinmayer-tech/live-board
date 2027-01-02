import { newGraph, nodeOf, sizeProblem, type Graph, type Link, type Problem } from "./diagram-graph.ts";
import type { Direction } from "./diagram-layout.ts";
import { NAME, linesOf, words, type Statement } from "./diagram-lines.ts";
import type { LineHead, ShapeName } from "./elements.ts";

const HEADER = /^(?:flowchart|graph)(?:\s+(TB|TD|BT|LR|RL))?$/i;
export const DIRECTIONS: Record<string, Direction> = { TB: "down", TD: "down", BT: "up", LR: "right", RL: "left" };
/** Lines that style or group a flowchart. The boxes and links mean the same without them. */
const IGNORED = /^(?:classDef|class|style|linkStyle|click|direction|subgraph)\s|^(?:end|subgraph)$/;
/** The brackets around the words of a box, longest first. */
const BRACKETS: readonly [string, string, ShapeName][] = [
  ["([", "])", "round"], ["[[", "]]", "rect"], ["[(", ")]", "cylinder"], ["((", "))", "ellipse"], ["{{", "}}", "hexagon"],
  ["[/", "/]", "parallelogram"], ["[", "]", "rect"], ["(", ")", "round"], ["{", "}", "diamond"],
];
const ARROW = /^(<?)(?:-\.+->|={2,}>|-{1,}>|→|-{2,}[xo](?=[\s|])|-\.+-|={3,}|-{3,})/;
const WORDED = /^(<?)(--|==|-\.)\s*([^|]+?)\s*(?:-{2,}|={2,}|\.+-)(>?)/;

/** True for the first line of a Mermaid flowchart. */
export const isFlowHeader = (line: string): boolean => HEADER.test(line);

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
    nodeOf(this.graph, id);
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
    const head = ({ ">": "arrow", "→": "arrow", x: "bar", o: "circle" } as Partial<Record<string, LineHead>>)[line.at(-1) as string] ?? "none";
    return { text, dashed: /^<?-\./.test(line), thick: /^<?==/.test(line), heads: [back ? "arrow" : "none", head] };
  }
}

/** A flowchart also parts its lines with semicolons. */
const statementsOf = (text: string): Statement[] =>
  linesOf(text).flatMap(({ text: line, line: at }) => line.replace(/%%.*$/, "").split(";").map((part) => ({ text: part.trim(), line: at })).filter((part) => part.text !== ""));

export function readFlow(text: string): Graph | Problem {
  const lines = statementsOf(text);
  const header = HEADER.exec(lines[0]?.text ?? "");
  const graph = newGraph(DIRECTIONS[(header?.[1] ?? "TD").toUpperCase()]);
  for (const { text: statement, line } of header ? lines.slice(1) : lines) {
    if (IGNORED.test(statement)) continue;
    if (!new Reader(statement, graph).read()) return { problem: `line ${line} is not a box or a link` };
    const problem = sizeProblem(graph);
    if (problem) return problem;
  }
  return graph;
}
