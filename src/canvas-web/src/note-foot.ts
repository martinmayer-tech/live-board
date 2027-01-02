import { tagsOf, type NoteItem } from "board-model";
import { NOTE_PADDING } from "./board-input.ts";
import type { Box } from "./geometry.ts";
import type { Measure } from "./item-text.ts";

/** The letters at the foot of a note, in world units. */
export const FOOT_SIZE = 10;
export const FOOT_COLOUR = "#4a4a45";
export const FOOT_ROW = 16;
export const CHIP_PADDING = 5;
const GAP = 4;
/** A lower note keeps its room for the text. */
export const LOWEST_NOTE = 70;

export type Chip = Box & { text: string };
export interface NoteFoot {
  /** The height that the text of the note can't use. */
  height: number;
  chips: Chip[];
  writer?: { text: string; x: number; y: number };
}

/** Text cut to a width in the letters of a foot. */
export function shortened(text: string, width: number, measure: Measure): string {
  if (measure(text, FOOT_SIZE, false) <= width) return text;
  let kept = [...text];
  while (kept.length > 0 && measure(`${kept.join("")}…`, FOOT_SIZE, false) > width) kept = kept.slice(0, -1);
  return `${kept.join("").trimEnd()}…`;
}

/** Places words in one row of chips. Words without room become a sign such as +2. */
export function packChips(tags: readonly string[], row: { x: number; y: number; w: number }, measure: Measure): Chip[] {
  const chips: Chip[] = [];
  let { x } = row;
  for (const [index, tag] of tags.entries()) {
    const rest = tags.length - index;
    // The room for a sign such as +2, unless this tag is the last.
    const more = rest > 1 ? measure(`+${rest}`, FOOT_SIZE, false) + 2 * CHIP_PADDING + GAP : 0;
    const left = row.x + row.w - x;
    const text = index === 0 ? shortened(tag, left - more - 2 * CHIP_PADDING, measure) : tag;
    const w = measure(text, FOOT_SIZE, false) + 2 * CHIP_PADDING;
    const fits = w + more <= left;
    const chip = fits ? { text, w } : { text: `+${rest}`, w: measure(`+${rest}`, FOOT_SIZE, false) + 2 * CHIP_PADDING };
    chips.push({ ...chip, x, y: row.y, h: FOOT_ROW - 2 });
    if (!fits) break;
    x += w + GAP;
  }
  return chips;
}

/** Where the tags and the writer of a note go, from its corner (ADR-0135). The board and the SVG file both use it. */
export function noteFoot(note: NoteItem, measure: Measure): NoteFoot | undefined {
  const tags = tagsOf(note.tags);
  if ((tags.length === 0 && !note.author) || note.h < LOWEST_NOTE) return undefined;
  const width = note.w - 2 * NOTE_PADDING;
  const rows = Number(tags.length > 0) + Number(note.author !== "");
  const top = note.h - NOTE_PADDING / 2 - rows * FOOT_ROW;
  const chips = packChips(tags, { x: NOTE_PADDING, y: top, w: width }, measure);
  return {
    height: rows * FOOT_ROW + NOTE_PADDING / 2,
    chips,
    ...(note.author ? { writer: { text: shortened(note.author, width, measure), x: NOTE_PADDING, y: note.h - NOTE_PADDING / 2 - FOOT_ROW } } : {}),
  };
}
