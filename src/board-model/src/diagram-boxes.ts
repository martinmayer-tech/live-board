import { newGraph, nodeOf, sizeProblem, type Graph, type Node, type Problem } from "./diagram-graph.ts";
import { DIRECTIONS } from "./diagram-flow.ts";
import { readRelation, words, type Statement } from "./diagram-lines.ts";
import type { ShapeName } from "./elements.ts";

/** Reads diagrams of boxes with relations: classes, entities, states, components, and use cases, in Mermaid and PlantUML (ADR-0151). */

/** The line between the parts of a class box. */
export const PART_LINE = "--";

/** Lines about looks and titles. The boxes and links mean the same without them. A box may have one of the words as its name, so more words must follow. */
const LOOKS = /^(?:!\w|'|%%|accTitle|accDescr|(?:autonumber|newpage|allow_mixing)$|together\s*\{?$|(?:skinparam|hide|show|scale|title|caption|header|footer|set|page|left header|right header|center footer|classDef|cssClass|style|click|link|callback|direction|remove|sprite|top to bottom|url)\s+[^\s:{[])/i;
const LEFT_TO_RIGHT = /^(?:left to right direction|direction\s+(?:LR|RL))$/i;
/** How each block that means nothing here starts and ends. */
const LONG: readonly [RegExp, RegExp][] = [
  [/^[hr]?note\b(?!.*(?::.|"|\{$))/i, /^(?:end ?|end[hr])note$/i], [/^legend\b/i, /^end ?legend$/i], [/^skinparam\b.*\{$/i, /^\}$/], [/^<style>/i, /^<\/style>$/i],
];
const SHORT_NOTE = /^[hr]?note\s+[^\s:{[]/i;

type Read = (statement: string, graph: Graph, scope: string) => boolean;

/** Runs a reader over each line that means something, and keeps the blocks that are open. */
function readAll(lines: readonly Statement[], read: Read, block: (statement: string, graph: Graph) => string | undefined): Graph | Problem {
  const graph = newGraph();
  const scopes: string[] = [""];
  let until: RegExp | undefined;
  for (const { text: raw, line } of lines) {
    // An empty pair of brackets opens and closes at once.
    const text = raw.replace(/\s*\{\s*\}$/, "");
    if (until) {
      if (until.test(text)) until = undefined;
      continue;
    }
    const relation = readRelation(text) ?? readRelation(text, true);
    if (LEFT_TO_RIGHT.test(text)) graph.direction = DIRECTIONS[/RL/i.test(text) ? "RL" : "LR"] as Graph["direction"];
    until = relation ? undefined : LONG.find(([start]) => start.test(text))?.[1];
    if (until) continue;
    if (!relation && (LOOKS.test(text) || LEFT_TO_RIGHT.test(text) || SHORT_NOTE.test(text) || text === PART_LINE || text === "||")) {
      if (text.endsWith("{")) scopes.push("");
      continue;
    }
    if (text === "}") {
      if (scopes.length === 1) return { problem: `line ${line} closes nothing` };
      scopes.pop();
      continue;
    }
    const opened = text.endsWith("{") ? block(text.slice(0, -1).trim(), graph) : undefined;
    if (opened !== undefined) scopes.push(opened);
    else if (!read(text, graph, scopes.at(-1) as string)) return { problem: `line ${line} is not a box or a link` };
    const problem = sizeProblem(graph);
    if (problem) return problem;
  }
  if (until) return { problem: "a note or a block has no end" };
  if (scopes.length > 1) return { problem: "a { has no }" };
  const linked = new Set(graph.links.flatMap(({ from, to }) => [from, to]));
  for (const node of graph.nodes.values()) if (node.group && !linked.has(node.id)) graph.nodes.delete(node.id);
  return graph;
}

/** Adds a relation between boxes that come into being with it. */
function relate(statement: string, graph: Graph, name: (raw: string, end: "from" | "to") => string, entity = false): boolean {
  const relation = readRelation(statement, entity);
  if (!relation) return false;
  const ends = { from: name(relation.from, "from"), to: name(relation.to, "to") };
  // PlantUML writes a hidden link to shift a box, and nobody sees it.
  if (/\[hidden\]/i.test(statement)) return true;
  graph.links.push({ ...relation, ...ends, thick: false });
  return true;
}

// Classes

interface Parts {
  kind: string;
  name: string;
  fields: string[];
  methods: string[];
}

const CLASS = /^(?:(abstract|static)\s+)?(class|interface|enum|annotation|entity|struct|object|record|exception|protocol|abstract)\s+(?:class\s+)?("[^"]+"|`[^`]+`|[^\s{[:<"]+)(?:\s*\["([^"]+)"\])?(?::::\w+)?(?:\s+as\s+("[^"]+"|[^\s{<]+))?\s*(<<[^>]+>>)?\s*(?:#[\w/|\\-]+)?\s*(?:extends\s+([\w.,\s]+?))?\s*(?:implements\s+([\w.,\s]+?))?$/i;
const GENERIC = /~([^~]+)~/g;
const KIND_MARK = /^<<\s*([^>]+?)\s*>>\s*(.*)$/;
const SPACE = /^(?:package|namespace|rectangle|folder|frame|node|cloud|database)\b/i;

export function readClasses(lines: readonly Statement[]): Graph | Problem {
  const parts = new Map<string, Parts>();
  const plain = (raw: string) => words(raw).replace(GENERIC, "<$1>").replace(/^\(\)\s*/, "");
  const idOf = (raw: string) => words(raw).replace(/~.*$/, "").replace(/<.*$/, "");
  const classOf = (raw: string, graph: Graph): Parts => {
    const id = idOf(raw);
    const known = parts.get(id);
    if (known) return known;
    const made = { kind: "", name: plain(raw), fields: [], methods: [] };
    parts.set(id, made);
    nodeOf(graph, id, "classBox");
    return made;
  };
  const member = (to: Parts, raw: string) => {
    // A rule or a title between members only groups them.
    if (/^(?:--|\.\.|==|__)/.test(raw)) return;
    const mark = KIND_MARK.exec(raw);
    if (mark?.[1] && !mark[2]) return void (to.kind = mark[1]);
    const text = raw.replace(/^\{(?:field|method|static|abstract)\}\s*/i, "").replace(GENERIC, "<$1>").replace(/[*$]$/, "");
    (/\(.*\)/.test(text) ? to.methods : to.fields).push(text);
  };
  const declare = (statement: string, graph: Graph): string | undefined => {
    const found = CLASS.exec(statement);
    if (!found) return undefined;
    const [, prefix, kind = "", first = "", label, second, mark, above, face] = found;
    // `class "Long name" as Short` and `class Short as "Long name"` mean the same.
    const [id, name] = second === undefined ? [first, label ?? plain(first)] : first.startsWith('"') ? [second, words(first)] : [first, words(second)];
    const made = classOf(id, graph);
    made.name = name;
    made.kind = mark?.slice(2, -2).trim() ?? (prefix?.toLowerCase() === "abstract" || kind.toLowerCase() === "abstract" ? "abstract" : ["class", "entity", "object"].includes(kind.toLowerCase()) ? made.kind : kind.toLowerCase());
    for (const [names, dashed] of [[above, false], [face, true]] as const) {
      for (const parent of names?.split(",").map((part) => part.trim()).filter(Boolean) ?? []) {
        classOf(parent, graph);
        graph.links.push({ from: idOf(parent), to: idOf(id), text: "", dashed, thick: false, heads: ["hollowTriangle", "none"] });
      }
    }
    return idOf(id);
  };
  const graph = readAll(
    lines,
    (statement, into, scope) => {
      const inside = parts.get(scope);
      if (inside) return member(inside, statement), true;
      const mark = KIND_MARK.exec(statement);
      if (mark?.[1] && mark[2]) return (classOf(mark[2], into).kind = mark[1]), true;
      if (declare(statement, into) !== undefined) return true;
      if (relate(statement, into, (raw) => (classOf(raw, into), idOf(raw)))) return true;
      const line = /^("[^"]+"|[\p{L}\p{N}_.~]+)\s*:\s*(.+)$/u.exec(statement);
      const ball = /^\(\)\s*("[^"]+"|[\p{L}\p{N}_.]+)$/u.exec(statement);
      if (ball) return classOf(ball[1] as string, into), true;
      if (!line) return false;
      member(classOf(line[1] as string, into), line[2] as string);
      return true;
    },
    (statement, into) => declare(statement, into) ?? (SPACE.test(statement) ? "" : undefined),
  );
  if ("problem" in graph) return graph;
  for (const [id, { kind, name, fields, methods }] of parts) {
    const title = kind ? `«${kind}»\n${name}` : name;
    (graph.nodes.get(id) as Node).text = [title, ...(fields.length || methods.length ? [fields.join("\n"), methods.join("\n")] : [])].join(`\n${PART_LINE}\n`);
  }
  return graph;
}

// Entities

export function readEntities(lines: readonly Statement[]): Graph | Problem {
  const fields = new Map<string, string[]>();
  const entity = (raw: string, graph: Graph): string => {
    const id = words(raw);
    nodeOf(graph, id, "classBox");
    return id;
  };
  const DECLARED = /^("[^"]+"|[\p{L}\p{N}_-]+)(?:\s*\[("?[^\]]+?"?)\])?$/u;
  const declare = (statement: string, graph: Graph): string | undefined => {
    const found = DECLARED.exec(statement);
    if (!found) return undefined;
    const id = entity(found[1] as string, graph);
    if (found[2]) (graph.nodes.get(id) as Node).text = words(found[2]);
    return id;
  };
  const graph = readAll(
    lines,
    (statement, into, scope) => {
      if (scope) return fields.set(scope, [...(fields.get(scope) ?? []), statement.replace(/\s+"([^"]*)"$/, " ($1)")]), true;
      // Words may stand for the signs, such as `one to many`.
      return relate(statement, into, (raw) => entity(raw, into), true) || declare(statement, into) !== undefined;
    },
    declare,
  );
  if ("problem" in graph) return graph;
  for (const [id, own] of fields) {
    const node = graph.nodes.get(id) as Node;
    node.text = `${node.text}\n${PART_LINE}\n${own.join("\n")}`;
  }
  return graph;
}

// States

const DOT = 24;
const INK = "#1f2328";

/** Words after a colon take the place of the name in Mermaid. In PlantUML they stand under it. */
export function readStates(lines: readonly Statement[], under: boolean): Graph | Problem {
  const point = (graph: Graph, scope: string, end: "from" | "to"): string => {
    const id = `[*]${end}${scope}`;
    const node = nodeOf(graph, id, end === "from" ? "ellipse" : "eventEnd", "");
    node.size = { w: DOT, h: DOT };
    if (end === "from") node.fill = INK;
    return id;
  };
  const STATE = /^state\s+("[^"]+"|[\p{L}\p{N}_.]+)(?:\s+as\s+("[^"]+"|[\p{L}\p{N}_.]+))?\s*(<<\w+>>)?\s*(?:#[\w/|\\-]+)?(?:\s*:\s*(.+))?$/u;
  const declare = (statement: string, graph: Graph): string | undefined => {
    const found = STATE.exec(statement);
    if (!found) return undefined;
    const [, first = "", second, mark = "", text] = found;
    const [id, name] = second === undefined ? [words(first), words(first)] : first.startsWith('"') ? [second, words(first)] : [first, words(second)];
    const node = nodeOf(graph, id, "round");
    node.text = text ? `${name}\n${words(text)}` : name;
    if (/choice/i.test(mark)) Object.assign(node, { shape: "diamond", text: "", size: { w: 60, h: 60 } });
    if (/fork|join/i.test(mark)) Object.assign(node, { shape: "rect", text: "", size: { w: 120, h: 12 }, fill: INK });
    return id;
  };
  return readAll(
    lines,
    (statement, graph, scope) => {
      if (declare(statement, graph) !== undefined) return true;
      if (relate(statement, graph, (raw, end) => (raw === "[*]" || raw === "[H]" ? point(graph, scope, end) : nodeOf(graph, words(raw), "round").id))) return true;
      const described = /^([\p{L}\p{N}_.]+)(?:\s*:\s*(.+))?$/u.exec(statement);
      if (!described) return false;
      const node = nodeOf(graph, described[1] as string, "round");
      if (described[2]) node.text = node.text === node.id && !under ? words(described[2]) : `${node.text}\n${words(described[2])}`;
      return true;
    },
    (statement, graph) => {
      const id = declare(statement, graph);
      if (id !== undefined) (graph.nodes.get(id) as Node).group = true;
      return id;
    },
  );
}

// Components and use cases

const PARTS: Readonly<Record<string, ShapeName>> = {
  actor: "person", component: "component", usecase: "ellipse", interface: "junction", database: "cylinder", storage: "cylinder", cloud: "cloud", node: "cube", package: "package", folder: "package",
  rectangle: "rect", frame: "rect", card: "rect", agent: "rect", artifact: "document", file: "document", queue: "storedData", person: "person", boundary: "rect", control: "ellipse", entity: "rect", collections: "documents", stack: "documents", hexagon: "hexagon", label: "rect",
};
const KINDS = Object.keys(PARTS).join("|");
const PART = new RegExp(`^(${KINDS})/?\\s+("[^"]+"|\\[[^\\]]+\\]|\\([^)]+\\)|:[^:]+:|[\\p{L}\\p{N}_.]+)(?:\\s+as\\s+("[^"]+"|\\([^)]+\\)|[\\p{L}\\p{N}_.]+))?\\s*(?:<<[^>]+>>)?\\s*(?:#[\\w/|\\\\-]+)?$`, "iu");
const SHORT = /^(\[[^\]]+\]|\([^)]+\)|:[^:]+:|\(\)\s*(?:"[^"]+"|[\p{L}\p{N}_.]+))(?:\s+as\s+("[^"]+"|[\p{L}\p{N}_.]+))?\s*(?:<<[^>]+>>)?\s*(?:#[\w/|\\-]+)?$/u;

/** True for a line that starts a part of a component or use case diagram. */
export const isPart = (line: string): boolean => PART.test(line.replace(/\s*\{$/, "")) || SHORT.test(line);

export function readParts(lines: readonly Statement[]): Graph | Problem {
  const bare = (raw: string): string => words(/^(?:\[.*\]|\(.*\)|:.*:)$/s.test(raw) ? raw.slice(1, -1) : raw.replace(/^\(\)\s*/, ""));
  const shapeOf = (raw: string): ShapeName => (raw.startsWith("()") ? "junction" : raw.startsWith("(") ? "ellipse" : raw.startsWith("[") ? "component" : raw.startsWith(":") ? "person" : "rect");
  const add = (graph: Graph, first: string, second: string | undefined, shape: ShapeName): string => {
    const swap = second !== undefined && /^["(]/.test(second);
    const id = bare(second === undefined || swap ? first : second);
    const node = nodeOf(graph, id);
    Object.assign(node, { shape, text: bare(swap ? second : first) });
    if (shape === "person") node.size = { w: 100, h: 120 };
    if (shape === "junction") node.size = { w: 60, h: 60 };
    return id;
  };
  const declare = (statement: string, graph: Graph): string | undefined => {
    const long = PART.exec(statement);
    if (long) return add(graph, long[2] as string, long[3], PARTS[(long[1] as string).toLowerCase()] as ShapeName);
    const short = SHORT.exec(statement);
    return short ? add(graph, short[1] as string, short[2], shapeOf(short[1] as string)) : undefined;
  };
  return readAll(
    lines,
    (statement, graph) =>
      declare(statement, graph) !== undefined ||
      relate(statement, graph, (raw) => {
        const id = bare(raw);
        return graph.nodes.has(id) ? id : add(graph, raw, undefined, shapeOf(raw));
      }),
    (statement, graph) => {
      const id = declare(statement, graph);
      if (id !== undefined) (graph.nodes.get(id) as Node).group = true;
      return id ?? (/^(?:\w+)(?:\s+"[^"]*")?\s*$/.test(statement) ? "" : undefined);
    },
  );
}
