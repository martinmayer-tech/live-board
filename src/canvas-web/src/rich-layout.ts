import { isStyled, parseText, type TextRun } from "board-model";
import { LINE_HEIGHT, type Measure } from "./item-text.ts";

/** Letters of one look on one line, with their place from the left edge of the box. */
export interface PlacedRun extends TextRun {
  x: number;
  w: number;
}
export type PlacedLine = PlacedRun[];
export interface RichLayout {
  lines: PlacedLine[];
  /** The width of the longest line. */
  width: number;
}

/** What a box says about its text. */
export interface TextFrame {
  width: number;
  fontSize: number;
  bold: boolean;
  align: "left" | "center" | "right";
}

/** The room that a dot takes at each level of a list, as a part of the letter size. */
const STEP = 1.3;
export const LINK_COLOUR = "#1f4fc4";

const sameLook = (a: TextRun, b: TextRun): boolean => a.bold === b.bold && a.italic === b.italic && a.href === b.href && a.code === b.code && a.strike === b.strike;

/** The runs cut after each space, so a word may hold several looks. */
function wordsOf(runs: readonly TextRun[]): TextRun[][] {
  const words: TextRun[][] = [];
  let open = false;
  for (const run of runs) {
    for (const text of run.text.split(/(?<=\s)/)) {
      if (!text) continue;
      const piece = { ...run, text };
      if (open) (words.at(-1) as TextRun[]).push(piece);
      else words.push([piece]);
      open = !/\s$/.test(text);
    }
  }
  return words;
}

/** Joins neighbours of one look, so a line needs few drawings. */
function joined(pieces: readonly TextRun[]): TextRun[] {
  const runs: TextRun[] = [];
  for (const piece of pieces) {
    const last = runs.at(-1);
    if (last && sameLook(last, piece)) last.text += piece.text;
    else runs.push({ ...piece });
  }
  const last = runs.at(-1);
  if (last) last.text = last.text.trimEnd();
  return runs.filter((run) => run.text !== "");
}

/** Breaks runs at spaces to fit a width. A word that is too long breaks where it must. It stops past the given number of lines. */
export function wrapRuns(runs: readonly TextRun[], room: number, size: (run: TextRun) => number, most = Infinity): TextRun[][] {
  const sizeOf = (some: readonly TextRun[]): number => joined(some).reduce((sum, run) => sum + size(run), 0);
  const lines: TextRun[][] = [];
  let line: TextRun[] = [];
  const end = () => {
    lines.push(joined(line));
    line = [];
  };
  for (const word of wordsOf(runs)) {
    if (lines.length > most) return lines;
    if (sizeOf([...line, ...word]) <= room) {
      line.push(...word);
      continue;
    }
    if (line.length) end();
    if (sizeOf(word) <= room) {
      line = word;
      continue;
    }
    for (const piece of word) {
      for (const letter of piece.text) {
        if (lines.length > most) return lines;
        const next = { ...piece, text: letter };
        if (line.length && sizeOf([...line, next]) > room) end();
        line.push(next);
      }
    }
  }
  end();
  return lines;
}

/**
 * Places text with marks in lines, or gives undefined for text of one look, which the board draws in one piece (ADR-0135).
 * The board and the SVG file both use it, so they break lines alike.
 */
export function layoutText(text: string, { width, fontSize, bold, align }: TextFrame, measure: Measure): RichLayout | undefined {
  const source = parseText(text);
  if (!isStyled(source)) return undefined;
  const size = (run: TextRun): number => measure(run.text, fontSize, bold || run.bold === true, run.italic === true);
  const lines: { runs: TextRun[]; indent: number; mark: string; w: number; list: boolean }[] = [];
  for (const { mark, level, runs } of source) {
    const markWidth = mark ? Math.max(fontSize * STEP, measure(mark, fontSize, bold) + fontSize * 0.4) : 0;
    // A narrow box keeps at least half of its width for the words.
    const indent = Math.min(width / 2, mark ? level * fontSize * STEP + markWidth : 0);
    const room = Math.max(1, width - indent);
    wrapRuns(runs, room, size).forEach((done, i) => {
      lines.push({ runs: done, indent, mark: i === 0 ? mark : "", w: indent + done.reduce((sum, run) => sum + size(run), 0), list: mark !== "" });
    });
  }

  const longest = Math.max(0, ...lines.map((line) => line.w));
  const side = { left: 0, center: 0.5, right: 1 }[align];
  // The lines of a list start below each other, however the rest of the text is set.
  const listStart = (width - Math.max(0, ...lines.filter((line) => line.list).map((line) => line.w))) * side;
  return {
    width: longest,
    lines: lines.map(({ runs, indent, mark, w, list }) => {
      const start = list ? listStart : (width - w) * side;
      let x = start + indent;
      const placed: PlacedLine = runs.map((run) => {
        const at = { ...run, x, w: size(run) };
        x += at.w;
        return at;
      });
      const markWidth = mark ? measure(mark, fontSize, bold) : 0;
      return mark ? [{ text: mark, x: start + indent - markWidth - fontSize * 0.4, w: markWidth }, ...placed] : placed;
    }),
  };
}

/** The height of a laid out text. */
export const layoutHeight = ({ lines }: RichLayout, fontSize: number): number => lines.length * fontSize * LINE_HEIGHT;
