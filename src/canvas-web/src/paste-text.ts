import { MAX_TABLE_ROWS, MAX_TABLE_TEXT, cellsOf, cutText, isDiagramText, joinCells, joinShares, noteItem, type BoardItem } from "board-model";
import { diagramItems } from "./diagram-items.ts";

const MAX_LINES = 200;
const SHORT_LINE = 80;
const COLUMNS = 5;

const LETTER_WIDTH = 8;

/** Cells from a spreadsheet, which puts a tab between them. */
function tableOf(text: string): BoardItem | undefined {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  if (!lines.every((line) => line.includes("\t"))) return undefined;
  const rows = cellsOf(lines.join("\n")).map((row) => row.map((cell) => cell.trim()));
  const cells = joinCells(rows);
  if (lines.length > MAX_TABLE_ROWS || cells.length > MAX_TABLE_TEXT) return undefined;
  const widths = (rows[0] as string[]).map((_, i) => Math.min(280, Math.max(80, 24 + LETTER_WIDTH * Math.max(...rows.map((row) => (row[i] as string).length)))));
  return {
    id: "table", kind: "table", x: 0, y: 0, w: widths.reduce((sum, width) => sum + width, 0), h: rows.length * 33, z: 0, group: "", locked: false, by: "",
    cells, columns: joinShares(widths), header: rows.length > 1, textColour: "#1f2328", fontSize: 14, fill: "#ffffff", stroke: "#c9c9c2",
  };
}

/** Plain text as board items. Cells from a spreadsheet become a table. A Mermaid flowchart becomes a diagram, a list of short lines becomes one note per line, and other text one text block. */
export function itemsFromText(text: string): BoardItem[] {
  const table = tableOf(text);
  if (table) return [table];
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
