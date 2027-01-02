import { newGraph, nodeOf, sizeProblem, type Graph, type Problem } from "./diagram-graph.ts";
import { words } from "./diagram-lines.ts";
import type { ShapeName } from "./elements.ts";

/** Reads mind maps: by the space before each line in Mermaid, and by the number of stars in PlantUML (ADR-0151). */
const ROOT = "#d9c2ff";
const BRANCH = "#e6e6e1";
const SHAPES: readonly [RegExp, ShapeName][] = [[/^\(\((.*)\)\)$/s, "ellipse"], [/^\)\)(.*)\(\($/s, "cloud"], [/^\)(.*)\($/s, "cloud"], [/^\{\{(.*)\}\}$/s, "hexagon"], [/^\[(.*)\]$/s, "rect"], [/^\((.*)\)$/s, "round"]];

function branch(raw: string): { text: string; shape: ShapeName } {
  // The id before the brackets never shows.
  const body = raw.replace(/^[\p{L}\p{N}_-]+(?=[([{)])/u, "");
  for (const [pattern, shape] of SHAPES) {
    const inside = pattern.exec(body)?.[1];
    if (inside !== undefined) return { text: words(words(inside)), shape };
  }
  return { text: words(words(raw)), shape: "round" };
}

/** Reads a tree from lines that each say how deep they are. */
function readTree(lines: readonly { depth: number; text: string; shape: ShapeName }[]): Graph | Problem {
  const graph = newGraph("right");
  Object.assign(graph, { route: "curved", ordered: true });
  const above: { depth: number; id: string }[] = [];
  for (const [i, { depth, text, shape }] of lines.entries()) {
    while (above.length && (above.at(-1) as { depth: number }).depth >= depth) above.pop();
    const parent = above.at(-1);
    if (!parent && i > 0) return { problem: "a mind map has one middle" };
    const id = `n${i}`;
    nodeOf(graph, id, shape, text).fill = i === 0 ? ROOT : above.length === 1 ? BRANCH : "#ffffff";
    if (parent) graph.links.push({ from: parent.id, to: id, text: "", dashed: false, thick: above.length === 1, heads: ["none", "none"] });
    above.push({ depth, id });
    const problem = sizeProblem(graph);
    if (problem) return problem;
  }
  return graph;
}

export function readMermaidTree(lines: readonly string[]): Graph | Problem {
  return readTree(
    lines
      .map((line) => line.replace(/\t/g, "    ").replace(/%%.*$/, "").trimEnd())
      .filter((line) => line && !/^\s*:::?/.test(line))
      .map((line) => ({ depth: line.search(/\S/), ...branch(line.trim().replace(/:::[\w\s-]+$/, "")) })),
  );
}

const STAR = /^\s*([*+-]+|#+)(?:\[#?\w+\])?(_)?\s+(.+)$/;
export function readPlantTree(lines: readonly string[]): Graph | Problem {
  const rows: { depth: number; text: string; shape: ShapeName }[] = [];
  for (const [i, line] of lines.entries()) {
    if (/^\s*(?:$|'|@|(?:left|right) side|title|caption|header|footer|skinparam|scale|!)/.test(line)) continue;
    const found = STAR.exec(line);
    if (!found) return { problem: `line ${i + 1} is not a branch` };
    rows.push({ depth: (found[1] as string).length + (/^\s+[*+-]\s/.test(line) ? line.search(/\S/) : 0), text: words(found[3] as string), shape: found[2] ? "rect" : "round" });
  }
  return readTree(rows);
}
