import { LIST, docRuns, type TextRun } from "./rich-text.ts";

/** A part of a document, in the order of its lines (ADR-0149). */
export type DocBlock =
  | { kind: "heading"; level: 1 | 2 | 3; runs: TextRun[] }
  | { kind: "text" | "quote"; runs: TextRun[] }
  /** A line of a list. `done` says whether a task is, and `line` where a tick changes the text. */
  | { kind: "item"; mark: string; level: number; runs: TextRun[]; done?: boolean; line: number }
  /** `line` is its first line, and `lines` how many it takes. */
  | { kind: "code"; language: string; text: string; line: number; lines: number }
  /** The first row is the head. Each row has as many cells as the head. */
  | { kind: "table"; rows: TextRun[][][]; line: number; lines: number }
  | { kind: "rule" | "gap" };

const MAX_LEVEL = 5;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const FENCE = /^\s*(```|~~~)\s*([^\s`]*)/;
const QUOTE = /^\s*>\s?(.*)$/;
const TASK = /^\[([ xX])\](?:\s+|$)/;
const TABLE_LINE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

/** The cells of a table line. A bar after a backslash belongs to its cell. */
function cellsOfLine(line: string): string[] {
  const cells = line.trim().replace(/^\|/, "").split(/(?<!\\)\|/);
  if (cells.length > 1 && cells.at(-1)?.trim() === "") cells.pop();
  return cells.map((cell) => cell.trim());
}

const linesOf = (text: string): string[] => text.split(/\r\n|\r|\n/);

/** Reads Markdown as people write it. Each line stays a line, and what this reader doesn't know stays as it is. */
export function parseDoc(text: string): DocBlock[] {
  const lines = linesOf(text);
  const blocks: DocBlock[] = [];
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at] as string;
    const [, fence, language = ""] = FENCE.exec(line) ?? [];
    if (fence) {
      const end = lines.findIndex((next, i) => i > at && next.trim() === fence);
      const to = end < 0 ? lines.length : end;
      blocks.push({ kind: "code", language, text: lines.slice(at + 1, to).join("\n"), line: at, lines: Math.min(lines.length, to + 1) - at });
      at = to;
      continue;
    }
    const rule = lines[at + 1] ?? "";
    if (line.includes("|") && rule.includes("|") && TABLE_LINE.test(rule)) {
      const head = cellsOfLine(line);
      const rows = [head];
      const first = at;
      at++;
      while (lines[at + 1]?.includes("|")) rows.push(cellsOfLine(lines[++at] as string));
      blocks.push({ kind: "table", rows: rows.map((row) => head.map((_, i) => docRuns(row[i] ?? ""))), line: first, lines: at + 1 - first });
      continue;
    }
    const [, marks, title] = HEADING.exec(line) ?? [];
    if (marks) blocks.push({ kind: "heading", level: Math.min(3, marks.length) as 1 | 2 | 3, runs: docRuns(title as string) });
    else if (line.trim() === "") blocks.push({ kind: "gap" });
    else if (RULE.test(line)) blocks.push({ kind: "rule" });
    else if (QUOTE.test(line)) blocks.push({ kind: "quote", runs: docRuns((QUOTE.exec(line) as RegExpExecArray)[1] as string) });
    else blocks.push(itemOf(line, at) ?? { kind: "text", runs: docRuns(line.trim()) });
  }
  return blocks;
}

function itemOf(line: string, at: number): DocBlock | undefined {
  const list = LIST.exec(line);
  if (!list) return undefined;
  const [start, space = "", dot, number] = list;
  const rest = line.slice(start.length);
  const task = TASK.exec(rest);
  const level = Math.min(MAX_LEVEL, Math.floor(space.replaceAll("\t", "  ").length / 2));
  const mark = dot ? "•" : (number as string);
  return task ? { kind: "item", mark, level, runs: docRuns(rest.slice(task[0].length)), done: task[1] !== " ", line: at } : { kind: "item", mark, level, runs: docRuns(rest), line: at };
}

/** Where the mark of a task stands in a text, so a tick changes one letter. Undefined when the line holds no task. */
export function taskAt(text: string, line: number): { at: number; done: boolean } | undefined {
  const lines = text.split("\n");
  const own = lines[line];
  const start = own === undefined ? undefined : LIST.exec(own)?.[0];
  if (own === undefined || start === undefined || !TASK.test(own.slice(start.length))) return undefined;
  const before = lines.slice(0, line).reduce((sum, each) => sum + each.length + 1, 0);
  const at = before + start.length + 1;
  return { at, done: text[at] !== " " };
}

const wordsIn = (runs: readonly TextRun[]): string => runs.map(({ text }) => text).join("");

/** The words of a document without its marks. */
export function plainDoc(text: string): string {
  return parseDoc(text)
    .map((block) => {
      switch (block.kind) {
        case "rule":
        case "gap": return "";
        case "code": return block.text;
        case "table": return block.rows.map((row) => row.map(wordsIn).join(" ")).join("\n");
        default: return wordsIn(block.runs);
      }
    })
    .filter((words) => words.trim() !== "")
    .join("\n");
}

/** The first heading, or the first words, which name the document. */
export function docTitle(text: string): string {
  const blocks = parseDoc(text);
  const heading = blocks.find((block) => block.kind === "heading");
  return ((heading && "runs" in heading ? wordsIn(heading.runs) : "") || (plainDoc(text).split("\n")[0] ?? "")).trim().slice(0, 120);
}
