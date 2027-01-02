import type * as Y from "yjs";
import { KINDS, isElementKind, rulesOf } from "./elements.ts";
import type { Rule } from "./elements.ts";
import { NOTE_FIELDS, addItem, listItems, topZ, updateItems, type BoardItem, type ItemPatch, type NewItem } from "./items.ts";
import { ID_PATTERN } from "./address.ts";
import { listLayers } from "./layers.ts";
import { cellsOf } from "./table-text.ts";
import { BoardModelError, generateId, listNotes, type Note } from "./notes.ts";
import { isPrivate, readSession } from "./session.ts";

/** One object with its id and kind. A field at its default is left out, so a list stays short (ADR-0122). */
export type ItemFacts = { id: string; kind: BoardItem["kind"] } & Record<string, unknown>;

/** What an agent may leave out of a new object. */
const SIZES: Partial<Record<string, { w: number; h: number }>> = {
  shape: { w: 160, h: 100 },
  text: { w: 240, h: 40 },
  frame: { w: 800, h: 600 },
  stamp: { w: 48, h: 48 },
  card: { w: 240, h: 120 },
  icon: { w: 48, h: 48 },
  code: { w: 420, h: 180 },
  doc: { w: 440, h: 560 },
  web: { w: 320, h: 120 },
};
const COLUMN = 160;
const ROW = 36;

/** The size of a new object without one. A table is as large as its cells need. */
function sizeOf({ kind, cells }: ItemPatch): { w: number; h: number } | undefined {
  if (kind !== "table") return SIZES[String(kind)];
  const rows = cellsOf(typeof cells === "string" ? cells : "");
  return { w: (rows[0] as string[]).length * COLUMN, h: rows.length * ROW };
}

/** The server sets these. `by` marks private writing, and `z` follows from the order. An agent calls nobody through an object. */
const OWN = new Set(["by", "z", "named"]);
/** An agent reads who wrote a note, and signs its own notes with its own name (ADR-0135). */
const SIGNED = "author";
/** A picture and a media file need their bytes on the server, and only people add those (ADR-0120). */
export const CLOSED_KINDS = ["image", "media"] as const;
const isClosed = (kind: string): boolean => (CLOSED_KINDS as readonly string[]).includes(kind);

const rulesFor = (kind: string): ReadonlyMap<string, Rule<unknown>> => (isElementKind(kind) ? new Map(rulesOf(kind)) : NOTE_FIELDS);

export function factsOf(item: BoardItem): ItemFacts {
  const place = item.kind === "connector" ? { x: item.x, y: item.y, w: item.w, h: item.h } : {};
  const fields = [...rulesFor(item.kind)].flatMap(([field, rule]): [string, unknown][] => {
    const value = (item as unknown as Record<string, unknown>)[field];
    return OWN.has(field) || value === rule.fallback ? [] : [[field, value]];
  });
  return { id: item.id, kind: item.kind, ...place, ...Object.fromEntries(fields) };
}

/** The ids of what people write in private at this moment. No agent reads them before the round ends (ADR-0117). */
function privateIds(doc: Y.Doc, items: readonly BoardItem[]): Set<string> {
  const { round } = readSession(doc);
  return new Set(items.filter((item) => isPrivate(item, round, "")).map((item) => item.id));
}

/** The notes that an agent may read. */
export function listOpenNotes(doc: Y.Doc): Note[] {
  if (readSession(doc).round === "") return listNotes(doc);
  const hidden = privateIds(doc, listItems(doc));
  return listNotes(doc).filter((note) => !hidden.has(note.id));
}

/** Every object except what people write in private at this moment, from back to front. */
export function openItems(doc: Y.Doc): BoardItem[] {
  const items = listItems(doc);
  const hidden = privateIds(doc, items);
  return items.filter((item) => !hidden.has(item.id));
}

/** Every object that an agent may read, from back to front. */
export const listFacts = (doc: Y.Doc): ItemFacts[] => openItems(doc).map(factsOf);

const refuse = (index: number, reason: string): never => {
  throw new BoardModelError(`item ${index + 1}: ${reason}`);
};

function check(index: number, kind: string, fields: ItemPatch): void {
  const rules = rulesFor(kind);
  for (const [field, value] of Object.entries(fields)) {
    const rule = OWN.has(field) || field === SIGNED ? undefined : rules.get(field);
    if (!rule) refuse(index, `a ${kind} has no field ${field.slice(0, 40)}`);
    else if (!rule.ok(value)) refuse(index, `${field} is not valid`);
  }
}

/**
 * Adds objects that name each other. An `id` counts inside the call alone, for the `from`, `to`, `link`, and `on` of others.
 * Later objects lie on top. A bad object throws and names itself, and the caller then drops the whole change.
 * `author` signs each note.
 */
export function addFacts(doc: Y.Doc, inputs: readonly ItemPatch[], author = ""): string[] {
  const present = new Map(listItems(doc).map((item) => [item.id, item]));
  const names = new Map<string, string>();
  const groups = new Map<string, string>();
  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  const ids = inputs.map((input, index) => {
    const id = generateId();
    if (input.id === undefined) return id;
    if (typeof input.id !== "string" || !ID_PATTERN.test(input.id)) refuse(index, "id is not valid");
    if (names.has(input.id as string)) refuse(index, "another item has the same id");
    names.set(input.id as string, id);
    return id;
  });
  const ready = inputs.map((input, index) => {
    const { kind, ...given }: ItemPatch = { ...sizeOf(input), ...input };
    delete given.id;
    if (typeof kind !== "string" || isClosed(kind) || (kind !== "note" && !isElementKind(kind))) return refuse(index, "kind is not valid");
    const id = ids[index] as string;
    if (typeof given.group === "string" && given.group && !groups.has(given.group)) groups.set(given.group, generateId());
    if (kind !== "connector") {
      const { x, y, w = 200, h = 120 } = given as Record<string, number>;
      if (typeof x !== "number" || typeof y !== "number") return refuse(index, "it needs x and y");
      boxes.set(id, { x, y, w, h });
    }
    return { id, kind, given };
  });
  /** The object that a name means: one of this call, or one on the board. */
  const target = (index: number, field: string, name: unknown): string => {
    if (name === undefined || name === "") return "";
    const id = names.get(name as string) ?? (present.has(name as string) ? (name as string) : "");
    return id || refuse(index, `${field} names no item`);
  };
  const base = topZ(doc);
  doc.transact(() => {
    ready.forEach(({ id, kind, given }, index) => {
      const fields: ItemPatch = { ...given };
      if (fields.link !== undefined) fields.link = target(index, "link", fields.link);
      if (typeof fields.group === "string") fields.group = groups.get(fields.group) ?? "";
      if (kind === "connector") {
        for (const [end, x, y] of [["from", "fromX", "fromY"], ["to", "toX", "toY"]] as const) {
          fields[end] = target(index, end, fields[end]);
          const box = boxes.get(fields[end] as string) ?? present.get(fields[end] as string);
          if (!box) continue;
          // A joined end rests here only if its object goes.
          fields[x] = box.x + box.w / 2;
          fields[y] = box.y + box.h / 2;
        }
      }
      check(index, kind, fields);
      try {
        addItem(doc, { ...fields, ...(kind === "note" ? { author } : {}), id, kind, z: base + index } as unknown as NewItem);
      } catch (error) {
        refuse(index, (error as Error).message);
      }
    });
  });
  return ids;
}

/** One change of an object that is on the board. */
export type FactsChange = { id: string } & ItemPatch;

/** Changes objects, all of them or none. A locked object changes only together with its lock. Returns nothing, and throws for a bad change. */
export function changeFacts(doc: Y.Doc, changes: readonly FactsChange[]): void {
  const present = new Map(listItems(doc).map((item) => [item.id, item]));
  const shut = new Set(listLayers(doc).filter((layer) => layer.locked).map((layer) => layer.id));
  const patches = new Map<string, ItemPatch>();
  changes.forEach(({ id, ...patch }, index) => {
    const item = present.get(id);
    if (!item) return refuse(index, "id names no item");
    if (patches.has(id)) refuse(index, "another change has the same id");
    if (item.locked && patch.locked === undefined) refuse(index, "the item is locked");
    if (shut.has(item.layer) && patch.layer === undefined) refuse(index, "the layer of the item is locked");
    check(index, item.kind, patch);
    for (const field of ["from", "to", "link"]) if (patch[field] && !present.has(patch[field] as string)) refuse(index, `${field} names no item`);
    patches.set(id, patch);
  });
  doc.transact(() => updateItems(doc, patches));
}

/** The fields of each kind, for a person or an agent who needs to know what it may write. */
export function fieldsOfKind(kind: string): string[] {
  return [...rulesFor(kind).keys()].filter((field) => !OWN.has(field) && field !== SIGNED);
}

/** The kinds that an agent adds. */
export const AGENT_KINDS = ["note", ...Object.keys(KINDS).filter((kind) => !isClosed(kind))] as const;
