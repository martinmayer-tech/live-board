import { LANGUAGES, MAX_CODE_LENGTH, MAX_TABLE_ROWS, MAX_TABLE_TEXT, cellsOf, cutText, isDiagramText, joinCells, joinShares, noteItem, type BoardItem, type Language, type NoteItem } from "board-model";
import { CODE_PADDING, codeLayout, type CodeItem } from "./code-layout.ts";
import { diagramItems } from "./diagram-items.ts";

export const MAX_LINES = 200;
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
    id: "table", kind: "table", x: 0, y: 0, w: widths.reduce((sum, width) => sum + width, 0), h: rows.length * 33, z: 0, group: "", locked: false, by: "", named: "",
    cells, columns: joinShares(widths), header: rows.length > 1, textColour: "#1f2328", fontSize: 14, fill: "#ffffff", stroke: "#c9c9c2",
  };
}

/** The names that people write after the three marks of a code block. */
const SHORT_NAMES: Readonly<Record<string, Language>> = {
  js: "javascript", jsx: "javascript", mjs: "javascript", ts: "typescript", tsx: "typescript", py: "python", cs: "csharp", "c#": "csharp", c: "cpp", "c++": "cpp", h: "cpp", golang: "go", rs: "rust",
  rb: "ruby", xml: "html", svg: "html", scss: "css", yml: "yaml", sh: "shell", bash: "shell", zsh: "shell", console: "shell",
};

/** Code between two lines of three marks, as chats and Markdown write it. */
function codeOf(text: string): BoardItem | undefined {
  const [, given = "", body = ""] = /^\s*```([^\s`]*)[^\n]*\n([\s\S]*?)\n?```\s*$/.exec(text.replace(/\r\n?/g, "\n")) ?? [];
  if (!body.trim() || body.length > MAX_CODE_LENGTH) return undefined;
  const name = given.toLowerCase();
  const language = SHORT_NAMES[name] ?? LANGUAGES.find((known) => known === name) ?? "text";
  const longest = Math.max(...body.split("\n").map((line) => line.length));
  const item: CodeItem = { id: "code", kind: "code", x: 0, y: 0, w: Math.round(Math.min(900, Math.max(240, longest * 8.6 + 2 * CODE_PADDING))), h: 40, z: 0, group: "", locked: false, by: "", named: "", text: body, language, dark: false, fontSize: 14 };
  return { ...item, h: codeLayout(item).height };
}

const linesOf = (text: string): string[] => text.split(/\r\n|\r|\n/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter((line) => line !== "");
const notesOf = (lines: readonly string[]): NoteItem[] => {
  const columns = Math.max(COLUMNS, Math.ceil(Math.sqrt(lines.length)));
  return lines.map((line, i) => noteItem({ id: `line${i}`, x: (i % columns) * 216, y: Math.floor(i / columns) * 136, w: 200, h: 120, text: cutText(line), colour: "#ffe58a", z: i }));
};
/** One note for each line of a list, without the marks of the list. */
export const notesFromText = (text: string): NoteItem[] => notesOf(linesOf(text).slice(0, MAX_LINES));

/** Plain text as board items. Cells from a spreadsheet become a table, and code between three marks a code block. A Mermaid flowchart becomes a diagram, a list of short lines becomes one note per line, and other text one text block. */
export function itemsFromText(text: string): BoardItem[] {
  const table = tableOf(text);
  if (table) return [table];
  const code = codeOf(text);
  if (code) return [code];
  const diagram = isDiagramText(text) ? diagramItems(text) : undefined;
  if (diagram && "items" in diagram) return diagram.items;
  const lines = linesOf(text);
  if (lines.length === 0) return [];
  if (lines.length === 1 || lines.length > MAX_LINES || lines.some((line) => line.length > SHORT_LINE)) {
    const body = cutText(text.trim());
    const rows = body.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 40)), 0);
    return [{
      id: "text", kind: "text", x: 0, y: 0, w: 400, h: rows * 26, z: 0, group: "", locked: false, by: "", named: "",
      text: body, textColour: "#1f2328", fontSize: 20, align: "left", bold: false, link: "",
    }];
  }
  return notesOf(lines);
}
