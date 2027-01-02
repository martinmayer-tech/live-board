/** Web links, media files, and the part of a picture that shows (ADR-0153). */

export const MAX_ADDRESS = 2048;
export const MAX_LINK_TITLE = 300;
export const MAX_LINK_ABOUT = 500;
export const MAX_MEDIA_NAME = 200;
/** A day. No file under the size limit plays longer. */
export const MAX_MEDIA_SECONDS = 86_400;
export const MEDIA_TYPES = ["video", "sound"] as const;
export const CORNERS = ["square", "round", "circle"] as const;

const ADDRESS = /^https?:\/\/[^\s/?#@"'<>\\]+(?:[/?#][^\s"<>\\]*)?$/i;
/** True for an address on the web, without a name and password in it. */
export const isWebAddress = (value: unknown): value is string => typeof value === "string" && value.length <= MAX_ADDRESS && ADDRESS.test(value);

/** True for words on one line. */
export const isLine = (value: unknown, most: number): boolean => typeof value === "string" && value.length <= most && !/\p{Cc}/u.test(value);

/** The words as one line that a field takes. */
export const lineOf = (text: string, most: number): string => text.replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, most).replace(/[\ud800-\udbff]$/, "");

/** The part of a picture that shows. Each number is a share of its width or height, from 0 to 1. */
export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The steps of a side, so that two pages store the same crop alike. */
const STEPS = 10_000;
/** The least side of a crop, in steps. */
const LEAST = 100;
const WHOLE: Crop = { x: 0, y: 0, w: 1, h: 1 };

const numbersOf = (text: string): number[] => text.split(",").map(Number);
/** True for a crop as a picture stores it: four whole numbers inside the picture, or nothing for all of it. */
export function isCrop(value: unknown): value is string {
  if (value === "") return true;
  if (typeof value !== "string" || !/^\d{1,5}(?:,\d{1,5}){3}$/.test(value)) return false;
  const [x, y, w, h] = numbersOf(value) as [number, number, number, number];
  return w >= LEAST && h >= LEAST && x + w <= STEPS && y + h <= STEPS;
}

export function cropOf(text: string): Crop {
  if (text === "" || !isCrop(text)) return WHOLE;
  const [x, y, w, h] = numbersOf(text) as [number, number, number, number];
  return { x: x / STEPS, y: y / STEPS, w: w / STEPS, h: h / STEPS };
}

/** The text of a crop, moved inside the picture. All of the picture is nothing. */
export function joinCrop(crop: Crop): string {
  const steps = (share: number) => Math.round(share * STEPS);
  const [w, h] = [crop.w, crop.h].map((side) => Math.min(STEPS, Math.max(LEAST, steps(side)))) as [number, number];
  const [x, y] = [Math.min(STEPS - w, Math.max(0, steps(crop.x))), Math.min(STEPS - h, Math.max(0, steps(crop.y)))];
  return w === STEPS && h === STEPS ? "" : [x, y, w, h].join(",");
}

/** The pictures that an object shows, by their hash. */
export const picturesOf = (item: object): string[] => {
  const { kind, picture, cover } = item as { kind?: unknown; picture?: unknown; cover?: unknown };
  const id = kind === "image" ? picture : kind === "web" || kind === "media" ? cover : "";
  return typeof id === "string" && id ? [id] : [];
};

/** A length as people write it, such as 1:05 or 1:02:03. */
export function clockOf(seconds: number): string {
  const all = Math.round(seconds);
  const two = (value: number) => String(value).padStart(2, "0");
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** The site of an address, without `www.`. */
export const siteOf = (address: string): string => /^https?:\/\/(?:www\.)?([^/?#:]+)/i.exec(address)?.[1]?.toLowerCase() ?? "";
