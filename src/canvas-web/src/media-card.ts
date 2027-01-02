import { clockOf, cropOf, siteOf, type Crop, type ElementOf } from "board-model";
import type { Box } from "./geometry.ts";
import { wrapText, type Measure } from "./item-text.ts";

/** How a web link, a video, or a sound looks on the board, for the canvas and for SVG alike (ADR-0153). Each place counts from the corner of the object. */
export interface MediaCard {
  ground: string;
  cover: Box | null;
  /** A strip over the lower edge of the cover, behind the words. */
  strip: Box | null;
  texts: { text: string; x: number; y: number; size: number; bold: boolean; colour: string }[];
  /** The round sign that says that a press plays it. */
  play: { x: number; y: number; r: number } | null;
}

export type WebItem = ElementOf<"web">;
export type MediaItem = ElementOf<"media">;
type PictureItem = ElementOf<"image">;

export const WEB_SIZE = { w: 320, h: 120 };
/** A card with a picture stands taller. */
export const WEB_PICTURE_SIZE = { w: 320, h: 270 };
export const SOUND_SIZE = { w: 300, h: 72 };
export const MEDIA_RADIUS = 8;
const PAD = 12;
const WORDS = 100;
const LINE = 1.3;
const INK = "#1f2328";
const MUTED = "#5b616b";

/** Lines that fit a width, with dots after the last one when words are left. */
function linesIn(text: string, width: number, most: number, size: number, bold: boolean, measure: Measure): string[] {
  if (!text || most < 1 || width < size) return [];
  const long = (words: string) => measure(words, size, bold);
  const lines = wrapText(text, width, long);
  if (lines.length <= most) return lines;
  let last = lines[most - 1] as string;
  while (last && long(`${last}...`) > width) last = last.slice(0, -1);
  return [...lines.slice(0, most - 1), `${last.trimEnd()}...`];
}

export function webCard(item: WebItem, measure: Measure, plays: boolean): MediaCard {
  const { w, h } = item;
  const tall = h >= 200;
  const cover = !item.cover ? null : tall ? { x: 0, y: 0, w, h: h - WORDS } : { x: 0, y: 0, w: Math.min(h, w * 0.4), h };
  const left = cover && !tall ? cover.w + PAD : PAD;
  const top = cover && tall ? cover.h + PAD * 0.7 : PAD;
  const width = w - left - PAD;
  const foot = h - PAD - 12;
  const texts: MediaCard["texts"] = [];
  let y = top;
  const add = (text: string, size: number, bold: boolean, colour: string, most: number) => {
    const step = size * LINE;
    for (const line of linesIn(text, width, Math.min(most, Math.floor((foot - 4 - y) / step)), size, bold, measure)) {
      texts.push({ text: line, x: left, y, size, bold, colour });
      y += step;
    }
  };
  // The address itself stands on the card, since anyone can write the other words.
  const site = siteOf(item.url);
  add(item.title || item.url, 14, true, INK, 2);
  y += 3;
  add(item.about, 12, false, MUTED, 6);
  const named = item.site && item.site.toLowerCase() !== site ? `${item.site}, ${site}` : site;
  for (const line of linesIn(measure(named, 12, false) > width ? site : named, width, 1, 12, false, measure)) texts.push({ text: line, x: left, y: foot, size: 12, bold: false, colour: MUTED });
  const seen = cover ?? { x: w - 44, y: h - 44, w: 32, h: 32 };
  return { ground: "#ffffff", cover, strip: null, texts, play: plays ? { x: seen.x + seen.w / 2, y: seen.y + seen.h / 2, r: Math.min(26, Math.min(seen.w, seen.h) / 2) } : null };
}

export function mediaCard(item: MediaItem, measure: Measure): MediaCard {
  const { w, h, type, name, seconds } = item;
  const clock = seconds ? clockOf(seconds) : "";
  if (type === "sound") {
    const r = Math.min(20, h / 2 - 6, w / 6);
    const left = 2 * r + 2 * PAD;
    const block = clock ? 36 : 18;
    const y = Math.max(4, (h - block) / 2);
    const texts = linesIn(name || "Sound", w - left - PAD, 1, 14, true, measure).map((text) => ({ text, x: left, y, size: 14, bold: true, colour: INK }));
    if (clock) texts.push({ text: clock, x: left, y: y + 20, size: 12, bold: false, colour: MUTED });
    return { ground: "#eef3ff", cover: null, strip: null, texts, play: { x: PAD + r, y: h / 2, r } };
  }
  const strip = { x: 0, y: Math.max(0, h - 30), w, h: Math.min(30, h) };
  const room = clock ? measure(clock, 12, false) : 0;
  const texts = linesIn(name || "Video", w - room - 3 * PAD, 1, 13, true, measure).map((text) => ({ text, x: PAD, y: strip.y + 7, size: 13, bold: true, colour: "#ffffff" }));
  if (clock) texts.push({ text: clock, x: w - PAD - room, y: strip.y + 8, size: 12, bold: false, colour: "#ffffff" });
  return { ground: "#23272e", cover: item.cover ? { x: 0, y: 0, w, h } : null, strip, texts, play: { x: w / 2, y: strip.y / 2, r: Math.max(4, Math.min(28, strip.y / 3, w / 6)) } };
}

/** The part of a picture that fills a box without a change of its shape. */
export function fillPart(picture: { w: number; h: number }, box: { w: number; h: number }): Crop {
  const scale = Math.max(box.w / picture.w, box.h / picture.h);
  const [w, h] = [Math.min(1, box.w / scale / picture.w), Math.min(1, box.h / scale / picture.h)];
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

/** How round the corners of a picture are. Undefined for the plain ones. */
export function cornersOf({ corners, w, h }: Pick<PictureItem, "corners" | "w" | "h">): { rx: number; ry: number } | undefined {
  if (corners === "circle") return { rx: w / 2, ry: h / 2 };
  const r = Math.min(w, h) * 0.12;
  return corners === "round" ? { rx: r, ry: r } : undefined;
}

/** The change that shows another part of a picture. What stays keeps its place and its size on the board. */
export function cropPatch(item: PictureItem, crop: Crop): Box {
  const now = cropOf(item.crop);
  const whole = { w: item.w / now.w, h: item.h / now.h };
  return { x: item.x + (crop.x - now.x) * whole.w, y: item.y + (crop.y - now.y) * whole.h, w: whole.w * crop.w, h: whole.h * crop.h };
}
