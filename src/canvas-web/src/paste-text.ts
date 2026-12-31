import { cutText, isDiagramText, noteItem, type BoardItem } from "board-model";
import { diagramItems } from "./diagram-items.ts";

const MAX_LINES = 200;
const SHORT_LINE = 80;
const COLUMNS = 5;

/** Plain text as board items. A Mermaid flowchart becomes a diagram, a list of short lines becomes one note per line, and other text one text block. */
export function itemsFromText(text: string): BoardItem[] {
  const diagram = isDiagramText(text) ? diagramItems(text) : undefined;
  if (diagram && "items" in diagram) return diagram.items;
  const lines = text.split(/\r\n|\r|\n/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter((line) => line !== "");
  if (lines.length === 0) return [];
  if (lines.length === 1 || lines.length > MAX_LINES || lines.some((line) => line.length > SHORT_LINE)) {
    const body = cutText(text.trim());
    const rows = body.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 40)), 0);
    return [{
      id: "text", kind: "text", x: 0, y: 0, w: 400, h: rows * 26, z: 0, group: "", locked: false, by: "",
      text: body, textColour: "#1f2328", fontSize: 20, align: "left", bold: false, link: "",
    }];
  }
  return lines.map((line, i) =>
    noteItem({ id: `line${i}`, x: (i % COLUMNS) * 216, y: Math.floor(i / COLUMNS) * 136, w: 200, h: 120, text: line, colour: "#ffe58a", z: i }),
  );
}
