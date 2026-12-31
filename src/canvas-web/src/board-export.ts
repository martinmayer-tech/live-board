import { itemsFromJson, itemsToJson, picturesFromJson, type BoardItem } from "board-model";
import type { BoardPictures } from "./board-pictures.ts";
import { unionOf, type Box } from "./geometry.ts";
import { FRAME_TITLE, withContents } from "./item-shape.ts";
import { itemSvg, type AddressOf, type SvgNode } from "./item-svg.ts";
import { FONT, FRAME_TITLE_COLOUR, type Measure } from "./item-text.ts";

const BOARD_COLOUR = "#f7f7f4";
const MARGIN = 40;

export interface Drawing {
  items: BoardItem[];
  box: Box;
}

/** What an export draws: the chosen items, or the whole board. One frame alone gives its screen, with no margin. */
export function drawingOf(items: readonly BoardItem[], chosen: readonly BoardItem[]): Drawing | undefined {
  const drawn = chosen.length ? withContents(items, chosen) : [...items];
  const [only] = chosen;
  if (chosen.length === 1 && only?.kind === "frame") return { items: drawn, box: { x: only.x, y: only.y, w: only.w, h: only.h } };
  const box = unionOf(drawn);
  if (!box) return undefined;
  const title = drawn.some((item) => item.kind === "frame") ? FRAME_TITLE.height : 0;
  return { items: drawn, box: { x: box.x - MARGIN, y: box.y - MARGIN - title, w: box.w + 2 * MARGIN, h: box.h + 2 * MARGIN + title } };
}

/** Text that is safe inside XML, which takes no control characters. */
const escape = (text: string): string => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`).replace(/[^\P{Cc}\n\t]|[\ufffe\uffff]/gu, "");
const KEPT = new Set(["preserveAspectRatio", "viewBox"]);
const attribute = (name: string): string => (KEPT.has(name) ? name : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`));

function write({ tag, attrs, children = [], text = "" }: SvgNode): string {
  const given = Object.entries(attrs).map(([name, value]) => ` ${attribute(name)}="${escape(String(value))}"`).join("");
  return `<${tag}${given}>${escape(text)}${children.map(write).join("")}</${tag}>`;
}

/** A drawing as an SVG file, which needs nothing from the network. */
export function svgFile({ items, box }: Drawing, measure: Measure, addressOf: AddressOf): string {
  const { x, y, w, h } = box;
  const titles = items.flatMap((item): SvgNode[] => {
    const inside = item.kind === "frame" && item.y - FRAME_TITLE.height >= y;
    return inside ? [{ tag: "text", attrs: { x: item.x, y: item.y - 10, fontSize: FRAME_TITLE.fontSize, fill: FRAME_TITLE_COLOUR }, text: item.text || "Frame" }] : [];
  });
  const ground: SvgNode = { tag: "rect", attrs: { x, y, width: w, height: h, fill: BOARD_COLOUR } };
  const nodes = [ground, ...items.flatMap((item) => itemSvg(item, measure, addressOf)), ...titles];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}" font-family="${FONT}">${nodes.map(write).join("")}</svg>`;
}

/** Large enough to print, and small enough for the memory of a graphics card. */
export function scaleFor({ w, h }: Box): number {
  return Math.min(2, 8192 / Math.max(w, h), Math.sqrt(32e6 / (w * h)));
}

export async function dataAddress(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  // One call takes only so many arguments, so long pictures go in parts.
  for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  return `data:${blob.type};base64,${btoa(text)}`;
}

function blobFrom(address: string): Blob {
  const [head = "", data = ""] = address.split(",");
  return new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], { type: head.slice(5, -7) });
}

/** The bytes of each picture among the items. It waits for those that this page has not shown yet. */
export async function picturesOf(items: readonly BoardItem[], pictures: Pick<BoardPictures, "blobOf">): Promise<Record<string, string>> {
  const ids = [...new Set(items.flatMap((item) => (item.kind === "image" ? [item.picture] : [])))];
  const addresses = await Promise.all(ids.map(async (id) => {
    const blob = await pictures.blobOf(id);
    return blob ? [[id, await dataAddress(blob)] as const] : [];
  }));
  return Object.fromEntries(addresses.flat());
}

export async function boardFile({ items }: Drawing, pictures: Pick<BoardPictures, "blobOf">): Promise<string> {
  return itemsToJson(items, await picturesOf(items, pictures));
}

/** Reads a board file, and gives its pictures to this board. Undefined means that the file is no board. */
export async function readBoardFile(json: string, pictures: Pick<BoardPictures, "add">): Promise<BoardItem[] | undefined> {
  const items = itemsFromJson(json);
  if (!items) return undefined;
  const ids = new Map<string, string>();
  for (const [id, address] of picturesFromJson(json)) {
    const added = await pictures.add(blobFrom(address));
    if (added) ids.set(id, added.id);
  }
  return items.map((item) => (item.kind === "image" ? { ...item, picture: ids.get(item.picture) ?? item.picture } : item));
}

/** Hands a file to the browser, which saves it. */
export function saveFile(blob: Blob, name: string): void {
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  link.click();
  // The browser reads the address after the click, so it goes later.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
