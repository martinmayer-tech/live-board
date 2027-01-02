import type * as Y from "yjs";
import { connectorPoints } from "./connect.ts";
import { NO_PAINT, type BoardElement } from "./elements.ts";
import { openItems } from "./facts.ts";
import type { BoardItem } from "./items.ts";
import { wellFormed } from "./notes.ts";
import { plainDoc } from "./markdown.ts";
import { plainText } from "./rich-text.ts";
import { stepsOf } from "./tasks.ts";
import { cellsOf } from "./table-text.ts";

/** A box, a round shape, the outline of a box, or a line. The four numbers are its place and size, or the two ends of the line. */
export type Mark = ["box" | "round" | "outline" | "line", number, number, number, number, string];
/** A small drawing of a board without its words, so a list shows it without the board (ADR-0147). */
export interface Sketch {
  w: number;
  h: number;
  marks: Mark[];
}
export interface Digest {
  sketch: Sketch;
  /** One line for each object with words. */
  words: string;
  /** The id of the object of each line. It stays apart, so that a search never finds a part of an id. */
  items: string;
}

/** The longer side of a sketch. */
export const SKETCH_SIZE = 400;
export const MAX_MARKS = 120;
export const MAX_WORDS = 200_000;
const MAX_WORDS_EACH = 2000;
const MAX_WORDS_DOC = 20_000;
const ROUND = new Set<string>(["ellipse", "cloud", "junction", "joinOr", "eventMiddle", "eventEnd", "eventMessage", "eventTimer"]);
const GREY = "#aeb4bd";

/** The words of an object that a search over boards reads. */
export function wordsOf(item: BoardItem | BoardElement): string {
  switch (item.kind) {
    case "image": return item.alt;
    case "web": return `${item.title} ${item.about} ${item.url}`;
    case "media":
    case "icon": return item.name;
    case "table": return cellsOf(item.cells).flat().map(plainText).join(" ");
    case "ink":
    case "stamp": return "";
    case "note": return `${plainText(item.text)} ${item.tags}`;
    case "card": return `${plainText(item.text)} ${item.person} ${item.tags} ${stepsOf(item.steps).map(({ text }) => text).join(" ")}`;
    case "code": return item.text;
    case "doc": return plainDoc(item.text);
    default: return plainText(item.text);
  }
}

function markOf(item: BoardItem): Mark | undefined {
  const box = (kind: Mark[0], colour: string, h = item.h): Mark => [kind, item.x, item.y, item.w, h, colour];
  switch (item.kind) {
    case "connector": {
      const points = connectorPoints(item);
      const [first, last] = [points[0], points.at(-1)];
      return first && last && ["line", first.x, first.y, last.x, last.y, item.stroke];
    }
    case "note": return box("box", item.colour);
    case "shape": return item.fill === NO_PAINT ? box("outline", item.stroke) : box(ROUND.has(item.shape) ? "round" : "box", item.fill);
    case "text": return item.text ? box("box", item.textColour, Math.min(item.h, item.fontSize / 2)) : undefined;
    case "doc":
    case "frame":
    case "table": return box(item.fill === NO_PAINT ? "outline" : "box", item.fill === NO_PAINT ? GREY : item.fill);
    case "card": return box("box", item.fill === NO_PAINT ? GREY : item.fill);
    case "code": return box("box", item.dark ? "#1f2328" : GREY);
    case "web":
    case "media":
    case "image": return box("box", GREY);
    case "icon":
    case "ink": return box("outline", item.stroke);
    case "stamp": return undefined;
  }
}

const areaOf = ([kind, , , w, h]: Mark) => (kind === "line" ? 0 : w * h);

function sketchOf(items: readonly BoardItem[]): Sketch {
  const all = items.map(markOf).filter((mark) => mark !== undefined);
  // The large things make a board easy to tell, so the small ones go first.
  const kept = new Set([...all].sort((a, b) => areaOf(b) - areaOf(a)).slice(0, MAX_MARKS));
  const marks = all.filter((mark) => kept.has(mark));
  if (marks.length === 0) return { w: 0, h: 0, marks: [] };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [kind, x, y, a, b] of marks) {
    const [x2, y2] = kind === "line" ? [a, b] : [x + a, y + b];
    [left, top, right, bottom] = [Math.min(left, x, x2), Math.min(top, y, y2), Math.max(right, x, x2), Math.max(bottom, y, y2)];
  }
  const scale = SKETCH_SIZE / Math.max(right - left, bottom - top, 1);
  const across = (x: number) => Math.round((x - left) * scale);
  const down = (y: number) => Math.round((y - top) * scale);
  const long = (length: number) => Math.max(1, Math.round(length * scale));
  return {
    w: long(right - left),
    h: long(bottom - top),
    marks: marks.map(([kind, x, y, a, b, colour]) => [kind, across(x), down(y), ...(kind === "line" ? ([across(a), down(b)] as const) : ([long(a), long(b)] as const)), colour]),
  };
}

/** What a list and a search need to know about a board. It leaves out what people write in private at this moment. */
export function digestOf(doc: Y.Doc): Digest {
  const items = openItems(doc);
  const lines = items.flatMap((item) => {
    const words = wordsOf(item).replace(/\s+/g, " ").trim().slice(0, item.kind === "doc" ? MAX_WORDS_DOC : MAX_WORDS_EACH);
    return words ? [{ id: item.id, words: words.replaceAll("\0", "") }] : [];
  });
  let room = MAX_WORDS;
  const fits = lines.filter(({ words }) => {
    if (words.length >= room) return false;
    room -= words.length + 1;
    return true;
  });
  return { sketch: sketchOf(items), words: fits.map(({ words }) => words).join("\n"), items: fits.map(({ id }) => id).join("\n") };
}

/** The objects whose words hold at least one of the wanted ones, the best first. `wanted` is in lower case. */
export function placesOf({ words, items }: Pick<Digest, "words" | "items">, wanted: readonly string[], limit: number): { item: string; words: string }[] {
  const ids = items.split("\n");
  const found = words.split("\n").flatMap((text, line) => {
    const item = ids[line];
    const lower = text.toLowerCase();
    const at = wanted.map((word) => lower.indexOf(word)).filter((place) => place >= 0);
    if (!item || at.length === 0) return [];
    const from = Math.max(0, Math.min(...at) - 30);
    return [{ item, words: `${from > 0 ? "…" : ""}${wellFormed(text.slice(from, from + 120))}`, hits: at.length }];
  });
  return found.sort((a, b) => b.hits - a.hits).slice(0, limit).map(({ item, words: text }) => ({ item, words: text }));
}
