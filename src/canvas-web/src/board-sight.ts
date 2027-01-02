import type { BoardItem } from "board-model";
import { overlaps, type Box } from "./geometry.ts";
import { LABEL_WIDTH } from "./connector-line.ts";
import { FRAME_TITLE } from "./item-shape.ts";
import { LABEL_PADDING, LINE_HEIGHT } from "./item-text.ts";

/** What an outline, an arrow head, a frame title, and a link mark may add around an object, in world units. */
const EDGE = 40;
/** The widest letters are about as wide as they are tall. */
const LETTER = 1;
/** Letters smaller than this on the screen are a blur, so the board leaves them out. */
const MIN_LETTERS = 3;

/** No text needs more height than this. Wrapped lines are at least half full in pairs. */
export function mostTextHeight(text: string, fontSize: number, width: number): number {
  const lines = text.split("\n").reduce((sum, line) => {
    const length = line.length * fontSize * LETTER;
    return sum + (length <= width ? 1 : Math.ceil((2 * length) / Math.max(width, fontSize)));
  }, 0);
  return lines * fontSize * LINE_HEIGHT;
}

/** How far the drawing of an object may go past its box. */
function spillOf(item: BoardItem): number {
  const line = "strokeWidth" in item ? item.strokeWidth * 6 : 0;
  // A note cuts its text, and nothing else does.
  if (item.kind === "note" || item.kind === "card" || item.kind === "doc" || item.kind === "ink" || item.kind === "stamp") return EDGE + line;
  if (["image", "icon", "web", "media"].includes(item.kind)) return EDGE;
  if (item.kind === "frame") return EDGE + item.text.length * FRAME_TITLE.fontSize;
  // An agent may give a table less height than its words need.
  if (item.kind === "table") return EDGE + mostTextHeight(item.cells.replaceAll("\t", "\n"), item.fontSize, item.w / 20);
  // Long lines of code break, and an agent may give a block less height than they need.
  if (item.kind === "code") return EDGE + mostTextHeight(item.text.replaceAll("\t", "  "), item.fontSize, item.w / 2) * 1.5;
  if (!("text" in item) || !item.text) return EDGE + line;
  const width = item.kind === "connector" ? LABEL_WIDTH : item.w;
  return EDGE + line + width + mostTextHeight(item.text, item.fontSize, width - 2 * LABEL_PADDING);
}

/** True when some of the drawing may lie in the view. It never misses one, and it may keep a neighbour too many. */
export function inSight(item: BoardItem, view: Box): boolean {
  const spill = spillOf(item);
  return overlaps({ x: item.x - spill, y: item.y - spill, w: item.w + 2 * spill, h: item.h + 2 * spill }, view);
}

/** False for text too small to read at a zoom. */
export function readable(item: BoardItem, zoom: number): boolean {
  if (item.kind === "stamp" || item.kind === "icon") return true;
  return ("fontSize" in item ? item.fontSize : 14) * zoom >= MIN_LETTERS;
}
