import type { ElementOf } from "board-model";
import { LABEL_PADDING, LINE_HEIGHT, wrapText, type Measure } from "./item-text.ts";

/** One run of lines in a class box, from the corner of the box. */
export interface ClassPart {
  lines: string[];
  y: number;
  bold: boolean;
  middle: boolean;
}
const GAP = 6;
const PART_LINE = "--";

/**
 * How the words of a class box lie in it (ADR-0151). A line of two hyphens starts a new part under a rule.
 * The name is bold, and a mark such as «interface» above it isn't. Lines past the end of the box don't show.
 */
export function classLayout(item: Pick<ElementOf<"shape">, "text" | "w" | "h" | "fontSize">, measure: Measure): { parts: ClassPart[]; rules: number[]; step: number } {
  const step = item.fontSize * LINE_HEIGHT;
  const [parts, rules]: [ClassPart[], number[]] = [[], []];
  let y = GAP;
  const add = (texts: readonly string[], bold: boolean, middle: boolean) => {
    const lines = texts.flatMap((text) => wrapText(text, Math.max(1, item.w - 2 * LABEL_PADDING), (run) => measure(run, item.fontSize, bold)));
    const shown = lines.slice(0, Math.max(0, Math.floor((item.h - y) / step)));
    if (shown.length) parts.push({ lines: shown, y, bold, middle });
    y += lines.length * step;
  };
  const blocks: string[][] = [[]];
  for (const line of item.text.split("\n")) {
    if (line.trim() === PART_LINE) blocks.push([]);
    else (blocks.at(-1) as string[]).push(line);
  }
  blocks.forEach((block, i) => {
    if (i > 0) {
      y += GAP;
      if (y < item.h) rules.push(y);
      y += GAP;
      return add(block, false, false);
    }
    const marked = /^«.*»$/.test(block[0]?.trim() ?? "");
    if (marked) add(block.slice(0, 1), false, true);
    add(marked ? block.slice(1) : block, true, true);
  });
  return { parts, rules, step };
}
