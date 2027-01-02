import type * as Y from "yjs";
import { ID_PATTERN } from "./address.ts";
import { listItems, updateItems, type BoardItem } from "./items.ts";
import { BoardModelError, generateId } from "./notes.ts";
import { visibleName } from "./visible-text.ts";

const cleanName = (name: string): string => visibleName(name).trim();

/** The layers of a board, each as one plain value by its id (ADR-0151). Objects name their layer. */
export const LAYERS_ROOT = "layers";
export const MAX_LAYERS = 50;

export interface Layer {
  id: string;
  name: string;
  hidden: boolean;
  locked: boolean;
  /** When someone added it, which gives the order. */
  at: number;
}

const root = (doc: Y.Doc): Y.Map<unknown> => doc.getMap<unknown>(LAYERS_ROOT);

function readLayer(id: string, value: unknown): Layer | undefined {
  if (!ID_PATTERN.test(id) || typeof value !== "object" || value === null) return undefined;
  const { name, hidden, locked, at } = value as Record<string, unknown>;
  if (typeof name !== "string" || !name || cleanName(name) !== name || typeof at !== "number" || !Number.isFinite(at)) return undefined;
  return { id, name, hidden: hidden === true, locked: locked === true, at };
}

/** The layers in the order that people added them. */
export function listLayers(doc: Y.Doc): Layer[] {
  const layers = [...root(doc)].flatMap(([id, value]) => readLayer(id, value) ?? []);
  return layers.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).slice(0, MAX_LAYERS);
}

function store(doc: Y.Doc, { id, ...value }: Layer): void {
  root(doc).set(id, value);
}

export function addLayer(doc: Y.Doc, name: string, now = Date.now()): string {
  const clean = cleanName(name);
  if (!clean) throw new BoardModelError("a layer needs a name");
  if (listLayers(doc).length >= MAX_LAYERS) throw new BoardModelError(`a board holds at most ${MAX_LAYERS} layers`);
  const id = generateId();
  store(doc, { id, name: clean, hidden: false, locked: false, at: now });
  return id;
}

/** Changes a layer that is there. A name without letters changes nothing. */
export function changeLayer(doc: Y.Doc, id: string, patch: Partial<Pick<Layer, "name" | "hidden" | "locked">>): void {
  const layer = listLayers(doc).find((known) => known.id === id);
  const name = cleanName(patch.name ?? layer?.name ?? "");
  if (layer && name) store(doc, { ...layer, ...patch, name });
}

/** Takes a layer out. Its objects stay on the board without one. */
export function deleteLayer(doc: Y.Doc, id: string): void {
  doc.transact(() => {
    updateItems(doc, new Map(listItems(doc).filter((item) => item.layer === id).map((item) => [item.id, { layer: "" }])));
    root(doc).delete(id);
  });
}

/** The objects that a page shows: none of a hidden layer, and no line to one. An object of a locked layer is locked. */
export function onLayers(items: readonly BoardItem[], layers: readonly Layer[]): readonly BoardItem[] {
  const hidden = new Set(layers.filter((layer) => layer.hidden).map((layer) => layer.id));
  const locked = new Set(layers.filter((layer) => layer.locked).map((layer) => layer.id));
  if (hidden.size + locked.size === 0) return items;
  const gone = new Set(items.filter((item) => hidden.has(item.layer)).map((item) => item.id));
  return items
    .filter((item) => !gone.has(item.id) && !(item.kind === "connector" && (gone.has(item.from) || gone.has(item.to))))
    .map((item) => (locked.has(item.layer) && !item.locked ? { ...item, locked: true } : item));
}

/** Copies the layers that a page can read into another document. */
export function copyLayers(from: Y.Doc, to: Y.Doc): void {
  for (const layer of listLayers(from)) store(to, layer);
}
