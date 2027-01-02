import { NO_PAINT, parseDoc, type DocBlock, type ElementOf, type TextRun } from "board-model";
import { letterWidth } from "./code-layout.ts";
import { measureText, type Measure } from "./item-text.ts";
import { LINK_COLOUR, wrapRuns } from "./rich-layout.ts";

export type DocItem = ElementOf<"doc">;

/** Letters of one look. `y` is the top of their line, and `step` its height. Places start at the corner of the box. */
export interface DocText extends Omit<TextRun, "href" | "code"> {
  x: number;
  y: number;
  w: number;
  size: number;
  step: number;
  mono: boolean;
  link: boolean;
  colour: string;
}
export interface DocArea {
  x: number;
  y: number;
  w: number;
  h: number;
  /** How strong the colour of the letters is here. */
  alpha: number;
}
export interface DocLayout {
  texts: DocText[];
  areas: DocArea[];
  /** The boxes of the tasks. */
  ticks: { x: number; y: number; size: number; done: boolean }[];
  /** The height that it used, with the edges. */
  height: number;
  /** True when the box is too low for the rest. */
  cut: boolean;
}

export const DOC_PADDING = 24;
const LINE = 1.45;
const HEADS = { 1: 1.9, 2: 1.45, 3: 1.15 } as const;
const GAP = 0.6;
const LIST_STEP = 1.5;
const CELL = { x: 8, y: 5 };
const RULE = 0.3;
const GROUND = 0.07;
/** What an empty page says on the board. */
export const EMPTY_DOC = "Empty document";

/**
 * Lays out a document down to the lower edge of its box, as the board and the files of the board draw it (ADR-0149).
 * It stops there, so a long document costs no more than a short one.
 */
export function layoutDoc(item: Pick<DocItem, "text" | "w" | "h" | "fontSize" | "textColour">, measure: Measure = measureText, limit = item.h): DocLayout {
  const { fontSize, textColour: colour } = item;
  const layout: DocLayout = { texts: [], areas: [], ticks: [], height: 0, cut: false };
  const width = Math.max(1, item.w - 2 * DOC_PADDING);
  const bottom = limit - DOC_PADDING;
  const letter = letterWidth();
  const sizer = (size: number, bold: boolean) => (run: TextRun) => (run.code ? [...run.text].length * letter * size : measure(run.text, size, bold || run.bold === true, run.italic === true));
  let y = DOC_PADDING;

  /** Puts lines below each other, and returns false at the lower edge. */
  const put = (lines: readonly TextRun[][], x: number, top: number, size: number, bold: boolean, step = size * LINE): boolean => {
    for (const [i, line] of lines.entries()) {
      const at = top + i * step;
      if (at + step > bottom) return false;
      let left = x;
      for (const run of line) {
        const w = sizer(size, bold)(run);
        if (run.code) layout.areas.push({ x: left - size * 0.15, y: at + step * 0.1, w: w + size * 0.3, h: step * 0.8, alpha: GROUND });
        layout.texts.push({
          text: run.text, x: left, y: at, w, size, step, mono: run.code === true, link: run.href !== undefined, colour: run.href ? LINK_COLOUR : colour,
          ...(bold || run.bold ? { bold: true } : {}), ...(run.italic ? { italic: true } : {}), ...(run.strike ? { strike: true } : {}),
        });
        left += w;
      }
    }
    return true;
  };
  const paragraph = (runs: readonly TextRun[], indent = 0, size = fontSize, bold = false): boolean => {
    // What lies below the edge needs no lines.
    const lines = wrapRuns(runs, Math.max(1, width - indent), sizer(size, bold), Math.max(0, (bottom - y) / (size * LINE)));
    const whole = put(lines, DOC_PADDING + indent, y, size, bold);
    y += lines.length * size * LINE;
    return whole;
  };

  const place = (block: DocBlock): boolean => {
    switch (block.kind) {
      case "gap":
        y += fontSize * GAP;
        return true;
      case "rule":
        y += fontSize * GAP;
        if (y > bottom) return false;
        layout.areas.push({ x: DOC_PADDING, y, w: width, h: 1, alpha: RULE });
        y += fontSize * GAP;
        return true;
      case "heading":
        if (y > DOC_PADDING) y += fontSize * 0.4;
        return paragraph(block.runs, 0, fontSize * HEADS[block.level], true);
      case "text": return paragraph(block.runs);
      case "quote": {
        const top = y;
        const whole = paragraph(block.runs, fontSize);
        if (top < bottom) layout.areas.push({ x: DOC_PADDING, y: top, w: 3, h: Math.min(y, bottom) - top, alpha: RULE });
        return whole;
      }
      case "item": {
        // A narrow page keeps at least half of its width for the words.
        const indent = Math.min(width / 2, (block.level + 1) * fontSize * LIST_STEP);
        const left = DOC_PADDING + indent - fontSize * LIST_STEP;
        const top = y;
        const whole = paragraph(block.runs, indent);
        if (top + fontSize * LINE > bottom) return false;
        if (block.done === undefined) {
          const w = measure(block.mark, fontSize, false);
          put([[{ text: block.mark }]], Math.max(left, DOC_PADDING + indent - w - fontSize * 0.5), top, fontSize, false);
        } else layout.ticks.push({ x: left + fontSize * 0.2, y: top + fontSize * (LINE / 2 - 0.42), size: fontSize * 0.84, done: block.done });
        return whole;
      }
      case "code": {
        const size = fontSize * 0.9;
        const step = size * LINE;
        const columns = Math.max(1, Math.floor((width - 2 * CELL.x) / (letter * size)));
        const lines = block.text.replaceAll("\t", "  ").split("\n").flatMap((line) => {
          const letters = [...line];
          return Array.from({ length: Math.max(1, Math.ceil(letters.length / columns)) }, (_, i): TextRun[] => [{ text: letters.slice(i * columns, (i + 1) * columns).join("") }]);
        });
        const top = y;
        const h = lines.length * step + 2 * CELL.y;
        const fits = Math.max(0, Math.floor((bottom - top - CELL.y) / step));
        for (const [i, [run]] of lines.slice(0, fits).entries()) {
          if (run?.text.trim()) layout.texts.push({ text: run.text, x: DOC_PADDING + CELL.x, y: top + CELL.y + i * step, w: [...run.text].length * letter * size, size, step, mono: true, link: false, colour });
        }
        if (top < bottom) layout.areas.push({ x: DOC_PADDING, y: top, w: width, h: Math.min(h, bottom - top), alpha: GROUND });
        y += h;
        return y <= bottom;
      }
      case "table": return putTable(block.rows);
    }
  };

  const putTable = (rows: readonly TextRun[][][]): boolean => {
    const columns = (rows[0] as TextRun[][]).length;
    const share = width / columns;
    const line = (x: number, top: number, w: number, h: number) => layout.areas.push({ x, y: top, w, h, alpha: RULE });
    const start = y;
    let whole = true;
    for (const [r, row] of rows.entries()) {
      const cells = row.map((cell) => wrapRuns(cell, Math.max(1, share - 2 * CELL.x), sizer(fontSize, r === 0), Math.max(0, (bottom - y) / (fontSize * LINE))));
      const h = Math.max(...cells.map((lines) => lines.length)) * fontSize * LINE + 2 * CELL.y;
      if (y + h > bottom) {
        whole = false;
        break;
      }
      if (r === 0) layout.areas.push({ x: DOC_PADDING, y, w: width, h, alpha: GROUND });
      cells.forEach((lines, c) => put(lines, DOC_PADDING + c * share + CELL.x, y + CELL.y, fontSize, r === 0));
      line(DOC_PADDING, y, width, 1);
      y += h;
    }
    if (y > start) {
      line(DOC_PADDING, y, width, 1);
      for (let c = 0; c <= columns; c++) line(DOC_PADDING + c * share, start, 1, y - start);
    }
    return whole;
  };

  const blocks = item.text.trim() ? parseDoc(item.text) : [];
  // Empty lines at the end take no room.
  while (blocks.at(-1)?.kind === "gap") blocks.pop();
  if (blocks.length === 0) paragraph([{ text: EMPTY_DOC, italic: true }]);
  layout.cut = blocks.some((block) => !place(block));
  layout.height = y + DOC_PADDING;
  return layout;
}

const kept = new WeakMap<object, DocLayout>();
/** The drawing of a document on the board, which stays the same until the document changes. */
export function docLayout(item: DocItem): DocLayout {
  const known = kept.get(item);
  if (known) return known;
  const layout = layoutDoc(item);
  kept.set(item, layout);
  return layout;
}

/** The height that shows the whole document. */
export const docHeight = (item: DocItem): number => Math.ceil(layoutDoc(item, measureText, Infinity).height);

/** The ground of the page, which is white without a colour of its own. */
export const docGround = ({ fill }: Pick<DocItem, "fill">): string => (fill === NO_PAINT ? "#ffffff" : fill);
