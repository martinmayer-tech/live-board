import { readClasses, readEntities, readParts, readStates, isPart } from "./diagram-boxes.ts";
import { isFlowHeader, readFlow } from "./diagram-flow.ts";
import { drawGraph, type Diagram, type Graph, type Problem } from "./diagram-graph.ts";
import { MAX_DIAGRAM_LINKS, MAX_DIAGRAM_NODES } from "./diagram-layout.ts";
import { linesOf } from "./diagram-lines.ts";
import { isSequenceLine, readSequence } from "./diagram-sequence.ts";
import { readMermaidTree, readPlantTree } from "./diagram-tree.ts";
import { moveBends } from "./bends.ts";
import type { ItemPatch } from "./items.ts";

/** The most text and boxes of one diagram. Past them, a person can't read it either. */
export const MAX_DIAGRAM_TEXT = 20_000;
export { MAX_DIAGRAM_LINKS, MAX_DIAGRAM_NODES };
export type { Diagram };

const MERMAID = /^(?:sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|mindmap)$/;
const PLANT = /^@start(uml|mindmap)\b/i;

/** Mermaid text may start with settings, which change only its looks. */
const plainText = (text: string): string => text.replace(/^\ufeff/, "").replace(/^\s*---\r?\n[\s\S]*?\r?\n---[ \t]*(?=\r?\n)/, (head) => "\n".repeat(head.split("\n").length - 1)).replace(/%%\{[\s\S]*?\}%%/g, (head) => "\n".repeat(head.split("\n").length - 1));

const firstLine = (text: string): string => linesOf(plainText(text)).find((line) => !line.text.startsWith("%%"))?.text.split(";")[0]?.trim() ?? "";

/** True for text that says it is a diagram. */
export function isDiagramText(text: string): boolean {
  const first = firstLine(text);
  return isFlowHeader(first) || MERMAID.test(first) || PLANT.test(first);
}

/** PlantUML names no kind, so the lines decide. Comments between `/'` and `'/` leave blank lines. */
function readPlant(whole: string): Diagram | Graph | Problem {
  const text = whole.replace(/\/'[\s\S]*?'\//g, (part) => "\n".repeat(part.split("\n").length - 1));
  const all = linesOf(text);
  const start = all.findIndex((line) => PLANT.test(line.text));
  const end = all.findIndex((line) => /^@end/i.test(line.text));
  const lines = all.slice(start + 1, end < 0 ? undefined : end);
  if (/mindmap/i.test(all[start]?.text ?? "")) return readPlantTree(text.split(/\r\n|\r|\n/).map((line) => (/^\s*@/.test(line) ? "" : line)));
  const some = (test: (line: string) => boolean) => lines.some((line) => test(line.text));
  if (some((line) => /^(?:abstract\s|class\s|interface\s.*\{|enum\s)/i.test(line) || /(?:<\|[-.]|[-.]\|>)/.test(line))) return readClasses(lines);
  if (some((line) => /^state\s/i.test(line) || line.includes("[*]"))) return readStates(lines, true);
  if (some(isSequenceLine)) return readSequence(lines);
  // An actor appears in sequences and use cases. Only the second kind has other parts.
  if (some((line) => isPart(line) && !/^(?:actor|database|entity|queue|control|boundary|collections)\b/i.test(line)) || some((line) => /^(?:\[[^\]*]+\]|\([^)]+\))\s*[-.]|[-.]>?\s*(?:\[[^\]*]+\]|\([^)]+\))/.test(line))) return readParts(lines);
  return readSequence(lines);
}

function read(text: string): Diagram | Graph | Problem {
  if (text.length > MAX_DIAGRAM_TEXT) return { problem: `a diagram holds at most ${MAX_DIAGRAM_TEXT} characters` };
  const first = firstLine(text);
  if (PLANT.test(first)) return readPlant(text);
  const body = plainText(text);
  if (!MERMAID.test(first)) return readFlow(body);
  if (first === "mindmap") return readMermaidTree(body.slice(body.indexOf("mindmap") + "mindmap".length).split(/\r\n|\r|\n/));
  const lines = linesOf(body).map((line) => ({ ...line, text: line.text.replace(/\s*%%.*$/, "") })).filter((line) => line.text !== "");
  const rest = lines.slice(lines.findIndex((line) => line.text === first) + 1);
  if (first === "sequenceDiagram") return readSequence(rest, true);
  return first === "erDiagram" ? readEntities(rest) : first.startsWith("class") ? readClasses(rest) : readStates(rest, false);
}

/** Turns Mermaid or PlantUML text into objects, with the top left corner at 0, 0 (ADR-0122, ADR-0151). */
export function diagramFromText(text: string): Diagram {
  const found = read(text);
  return "nodes" in found ? drawGraph(found) : found;
}

/** The objects of a diagram at another place. */
export function moveDiagram(items: readonly ItemPatch[], dx: number, dy: number): ItemPatch[] {
  const along = (item: ItemPatch, field: string, by: number): ItemPatch => (typeof item[field] === "number" ? { [field]: item[field] + by } : {});
  return items.map((item) => ({
    ...item, ...along(item, "x", dx), ...along(item, "y", dy), ...along(item, "fromX", dx), ...along(item, "fromY", dy), ...along(item, "toX", dx), ...along(item, "toY", dy),
    ...(typeof item.bends === "string" ? { bends: moveBends(item.bends, dx, dy) } : {}),
  }));
}
