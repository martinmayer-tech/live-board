import * as Y from "yjs";
import { addItem, listItems } from "./items.ts";
import { PICTURE_PATTERN } from "./elements.ts";
import type { BoardItem, NewItem } from "./items.ts";

/** Marks the JSON of a board, on the clipboard and in a file (ADR-0112). */
export const BOARD_FORMAT = "live-board";
export const BOARD_FORMAT_VERSION = 1;
/** Most items that one paste or import adds. */
export const MAX_IMPORT_ITEMS = 20_000;

/** A file leaves the board, so it names nobody (ADR-0148). */
const nameless = (item: BoardItem): object => ({ ...item, named: undefined });

/** The contents of a board file. */
export interface BoardFile {
  format: string;
  version: number;
  items: object[];
}

export const boardFileOf = (items: readonly BoardItem[]): BoardFile => ({ format: BOARD_FORMAT, version: BOARD_FORMAT_VERSION, items: items.map(nameless) });

/** `pictures` holds the bytes of each picture as a data address, so a file works on any board (ADR-0120). */
export function itemsToJson(items: readonly BoardItem[], pictures: Readonly<Record<string, string>> = {}, media: Readonly<Record<string, string>> = {}): string {
  return JSON.stringify({ ...boardFileOf(items), ...(Object.keys(pictures).length ? { pictures } : {}), ...(Object.keys(media).length ? { media } : {}) });
}

const DATA_ADDRESS = { pictures: /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/, media: /^data:(?:video|audio)\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/]+=*$/ };

/** The pictures of a board file, by the hash that its items name. It drops everything else. */
export const picturesFromJson = (json: string): Map<string, string> => filesFromJson(json, "pictures");
/** The videos and sounds of a board file, by the id that its items name. */
export const mediaFromJson = (json: string): Map<string, string> => filesFromJson(json, "media");

function filesFromJson(json: string, part: keyof typeof DATA_ADDRESS): Map<string, string> {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return new Map();
  }
  const files: unknown = (value as Partial<Record<typeof part, unknown>> | null)?.[part];
  const good = ([id, address]: [string, unknown]) => PICTURE_PATTERN.test(id) && typeof address === "string" && DATA_ADDRESS[part].test(address);
  return new Map(typeof files === "object" && files !== null ? (Object.entries(files).filter(good) as [string, string][]) : []);
}

/**
 * Reads items from JSON that anyone may have written. Returns undefined for text that is not a board.
 * It drops each item that the schema refuses, so one bad item never stops the rest.
 */
export function itemsFromJson(json: string): BoardItem[] | undefined {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return undefined;
  }
  const { format, items } = (value ?? {}) as { format?: unknown; items?: unknown };
  if (format !== BOARD_FORMAT || !Array.isArray(items)) return undefined;
  const scratch = new Y.Doc();
  for (const item of items.slice(0, MAX_IMPORT_ITEMS) as unknown[]) {
    try {
      // The z of each item is set, so an add never measures the stack.
      addItem(scratch, { z: 0, ...(item as NewItem) });
    } catch {
      // The schema refused this one.
    }
  }
  const read = listItems(scratch);
  scratch.destroy();
  return read;
}
