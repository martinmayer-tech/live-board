import * as Y from "yjs";
import { addItem, listItems } from "./items.ts";
import type { BoardItem, NewItem } from "./items.ts";

/** Marks the JSON of a board, on the clipboard and in a file (ADR-0112). */
export const BOARD_FORMAT = "live-board";
export const BOARD_FORMAT_VERSION = 1;
/** Most items that one paste or import adds. */
export const MAX_IMPORT_ITEMS = 5000;

export function itemsToJson(items: readonly BoardItem[]): string {
  return JSON.stringify({ format: BOARD_FORMAT, version: BOARD_FORMAT_VERSION, items });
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
