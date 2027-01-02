import * as Y from "yjs";
import { ARRANGE, KINDS, Z_LIMIT, createElement, elementsRoot, isElementKind, listElements, readElement, rulesOf, writeFields } from "./elements.ts";
import type { BoardElement, ElementOf, NewElement, Rule } from "./elements.ts";
import { moveBends } from "./bends.ts";
import { settleThreads } from "./comments.ts";
import { withHops } from "./hops.ts";
import { resolveConnector, type ConnectorItem, type Target } from "./connect.ts";
import { NOTES_ROOT, NOTE_RULES, createNote, generateId, listNotes, readNote } from "./notes.ts";
import type { Note } from "./notes.ts";

/** A sticky note with every field filled, so code can treat it as one more element. */
export type NoteItem = Required<Note> & { kind: "note" };
export type BoxItem = NoteItem | Exclude<BoardElement, ElementOf<"connector">>;
export type BoardItem = BoxItem | ConnectorItem;
export type ItemKind = BoardItem["kind"];
export type ItemPatch = Record<string, unknown>;

export const NOTE_FIELDS: ReadonlyMap<string, Rule<unknown>> = new Map<string, Rule<unknown>>([
  ...Object.entries(NOTE_RULES),
  ...Object.entries(ARRANGE),
  ["text", KINDS.text.text],
]);

export function noteItem(note: Note): NoteItem {
  return { kind: "note", z: 0, group: "", locked: false, by: "", layer: "", named: "", fontSize: 14, tags: "", author: "", ...note };
}

/** Back to front. Frames lie behind everything else. Items at the same height keep the order of their ids, so every page draws alike. */
type Depth = { id: string; z: number; kind?: string };
export function byDepth(a: Depth, b: Depth): number {
  return Number(b.kind === "frame") - Number(a.kind === "frame") || a.z - b.z || (a.id < b.id ? -1 : 1);
}

/** Every object on the board, from back to front. */
export function listItems(doc: Y.Doc): BoardItem[] {
  const elements = listElements(doc);
  const boxes: BoxItem[] = listNotes(doc).map(noteItem);
  for (const element of elements) if (element.kind !== "connector") boxes.push(element);
  const targets = new Map<string, Target>(boxes.map((box) => [box.id, box]));
  const lines = elements.flatMap((element) => (element.kind === "connector" ? [resolveConnector(element, targets)] : []));
  return [...boxes, ...withHops(lines.sort(byDepth))].sort(byDepth);
}

/** The stored map of an item of either root. */
function mapOf(doc: Y.Doc, id: string): { map: Y.Map<unknown>; rules: ReadonlyMap<string, Rule<unknown>> } | undefined {
  const note = doc.getMap<unknown>(NOTES_ROOT).get(id);
  if (note instanceof Y.Map) return { map: note as Y.Map<unknown>, rules: NOTE_FIELDS };
  const element: unknown = elementsRoot(doc).get(id);
  if (!(element instanceof Y.Map)) return undefined;
  const kind: unknown = element.get("kind");
  return isElementKind(kind) ? { map: element as Y.Map<unknown>, rules: new Map(rulesOf(kind)) } : undefined;
}

/** One object as the board stores it. The ends of a connector stay as they are. */
export function readItem(doc: Y.Doc, id: string): NoteItem | BoardElement | undefined {
  const note = doc.getMap<unknown>(NOTES_ROOT).get(id);
  if (!(note instanceof Y.Map)) return readElement(id, elementsRoot(doc).get(id));
  const read = readNote(id, note as Y.Map<unknown>);
  return read && noteItem(read);
}

/**
 * Changes several items in one step, so others see one change and an undo takes it back whole.
 * It skips an item that is gone, and a field that the kind lacks. Returns the number of items it changed.
 */
export function updateItems(doc: Y.Doc, patches: ReadonlyMap<string, ItemPatch>): number {
  let count = 0;
  doc.transact(() => {
    for (const [id, patch] of patches) {
      const found = mapOf(doc, id);
      if (!found) continue;
      const known = Object.fromEntries(Object.entries(patch).filter(([field]) => found.rules.has(field)));
      if (writeFields(doc, found.map, found.rules, known)) count++;
    }
  });
  return count;
}

/** Removes items of either root in one step. A connector that joined one stays where it is, and a link to one goes. Returns the number removed. */
export function deleteItems(doc: Y.Doc, ids: Iterable<string>): number {
  const gone = new Set(ids);
  let count = 0;
  doc.transact(() => {
    const items = listItems(doc);
    settleThreads(doc, gone, items);
    updateItems(doc, new Map(items.filter((item) => !gone.has(item.id)).flatMap((item) => [...looseEnds(item, (id) => gone.has(id)), ...lostLink(item, gone)])));
    for (const id of gone) {
      for (const root of [doc.getMap(NOTES_ROOT), elementsRoot(doc)]) {
        if (!root.has(id)) continue;
        root.delete(id);
        count++;
      }
    }
  });
  return count;
}

/** The patch that lets go of each end whose object `leaves`, at the place where the end is now. */
function looseEnds(item: BoardItem, leaves: (id: string) => boolean): [string, ItemPatch][] {
  if (item.kind !== "connector") return [];
  const patch: ItemPatch = {
    ...(item.from && leaves(item.from) ? { from: "", fromX: item.startX, fromY: item.startY } : {}),
    ...(item.to && leaves(item.to) ? { to: "", toX: item.endX, toY: item.endY } : {}),
  };
  return Object.keys(patch).length ? [[item.id, patch]] : [];
}

/** The patch for an item that links to a frame which goes. */
function lostLink(item: BoardItem, gone: ReadonlySet<string>): [string, ItemPatch][] {
  return "link" in item && gone.has(item.link) ? [[item.id, { link: "" }]] : [];
}

/** The patch that moves an item. Only the loose ends and the bends of a connector move, since the others follow their objects. */
export function movePatch(item: BoardItem, dx: number, dy: number): ItemPatch {
  if (item.kind !== "connector") return { x: item.x + dx, y: item.y + dy };
  return {
    ...(item.from ? {} : { fromX: item.fromX + dx, fromY: item.fromY + dy }),
    ...(item.to ? {} : { toX: item.toX + dx, toY: item.toY + dy }),
    ...(item.bends ? { bends: moveBends(item.bends, dx, dy) } : {}),
  };
}

/** The height above everything on the board. */
export function topZ(doc: Y.Doc): number {
  return Math.min(Z_LIMIT, listItems(doc).reduce((top, item) => Math.max(top, item.z), 0) + 1);
}

/** Adds an item on top of the others. It takes an item as `listItems` gives it, and leaves out what isn't stored. */
export function addItem(doc: Y.Doc, input: NewItem): string {
  const placed = { ...input, z: input.z ?? topZ(doc) };
  if (placed.kind !== "note") {
    const stored = new Set(["id", "kind", ...(isElementKind(placed.kind) ? rulesOf(placed.kind).map(([field]) => field) : [])]);
    return createElement(doc, Object.fromEntries(Object.entries(placed).filter(([field]) => stored.has(field))) as unknown as NewElement);
  }
  return createNote(doc, placed);
}

export type NewItem = NewElement | ({ kind: "note" } & Parameters<typeof createNote>[1]);

/**
 * Copies items onto the board with new ids, moved by `dx` and `dy`, on top and in the same order.
 * Groups and links between the copies point at the copies. Returns the new ids in the given order.
 */
export function pasteItems(doc: Y.Doc, items: readonly BoardItem[], dx: number, dy: number): string[] {
  const ids = new Map<string, string>();
  const renamed = (id: string): string => {
    if (!ids.has(id)) ids.set(id, generateId());
    return ids.get(id) as string;
  };
  const copied = new Set(items.map((item) => item.id));
  /** A connector lets go of what stays behind, and joins the copies of the rest. */
  const copiedPlace = (item: BoardItem): ItemPatch => {
    if (item.kind !== "connector") {
      // A copied screen opens the copies. A copied button alone still opens the first screen.
      const link = "link" in item && copied.has(item.link) ? { link: renamed(item.link) } : {};
      return { ...movePatch(item, dx, dy), ...link };
    }
    const loose = { ...item, ...looseEnds(item, (id) => !copied.has(id))[0]?.[1] };
    return { from: loose.from && renamed(loose.from), to: loose.to && renamed(loose.to), fromX: loose.fromX, fromY: loose.fromY, toX: loose.toX, toY: loose.toY, ...movePatch(loose, dx, dy) };
  };
  const base = topZ(doc);
  const depth = new Map([...items].sort(byDepth).map((item, index) => [item.id, base + index]));
  doc.transact(() => {
    for (const item of items) {
      const copy = {
        ...item,
        ...copiedPlace(item),
        id: renamed(item.id),
        z: Math.min(Z_LIMIT, depth.get(item.id) as number),
        group: item.group && renamed(item.group),
        locked: false,
        // The news about the first one is enough.
        named: "",
      };
      addItem(doc, copy);
    }
  });
  return items.map((item) => renamed(item.id));
}

export type DepthMove = "front" | "back" | "forward" | "backward";

/** Moves items through the stack, and keeps their order among themselves. */
export function reorderItems(doc: Y.Doc, ids: ReadonlySet<string>, move: DepthMove): number {
  const all = listItems(doc);
  const chosen = all.filter((item) => ids.has(item.id));
  const others = all.filter((item) => !ids.has(item.id));
  if (chosen.length === 0) return 0;
  const first = all.indexOf(chosen[0] as BoardItem);
  const last = all.indexOf(chosen.at(-1) as BoardItem);
  // How many of the others stay below the chosen items.
  const below = {
    front: others.length,
    back: 0,
    forward: last - chosen.length + 2,
    backward: first - 1,
  }[move];
  const at = Math.max(0, Math.min(others.length, below));
  const next = [...others.slice(0, at), ...chosen, ...others.slice(at)];
  return updateItems(doc, new Map(next.map((item, index) => [item.id, { z: index + 1 }])));
}

/** Ties items together, so a press on one selects them all. Returns the id of the group. */
export function groupItems(doc: Y.Doc, ids: Iterable<string>): string {
  const group = generateId();
  updateItems(doc, new Map([...ids].map((id) => [id, { group }])));
  return group;
}

export function ungroupItems(doc: Y.Doc, ids: Iterable<string>): void {
  updateItems(doc, new Map([...ids].map((id) => [id, { group: "" }])));
}

/** The ids, plus every member of a group that one of them is in. */
export function withGroups(items: readonly BoardItem[], ids: Iterable<string>): Set<string> {
  const chosen = new Set(ids);
  const groups = new Set(items.filter((item) => item.group && chosen.has(item.id)).map((item) => item.group));
  return new Set(items.filter((item) => chosen.has(item.id) || groups.has(item.group)).map((item) => item.id));
}

/** True for an item with text that people edit in place. */
export type TextItem = Extract<BoardItem, { text: string }>;
export function hasText(item: BoardItem): item is TextItem {
  return "text" in item;
}
