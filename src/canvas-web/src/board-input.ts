import type { Note } from "board-model";
import { worldToScreen } from "./camera.ts";
import type { Camera, Point } from "./camera.ts";

// Pure board view logic, apart from PixiJS and the DOM, so Vitest runs it in Node (ADR-0014).

export const GRID_SPACING = 32;
export const MIN_GRID_PIXELS = 12;
export const NOTE_PADDING = 8;
export const NOTE_FONT_SIZE = 14;
const WHEEL_STEP_DELTA = 100;
export const MAX_WHEEL_STEPS = 3;
const LINE_DELTA_PIXELS = 33;
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;
const MAX_TEXT_RESOLUTION = 8;

export interface GridLayout {
  spacing: number;
  step: number;
  radius: number;
  first: Point;
}

export interface EditorBox {
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize: number;
  padding: number;
}

export interface ItemDiff {
  added: string[];
  changed: string[];
  removed: string[];
}

export type SelectionAction = "delete" | "clear";

/** What a key on the board canvas does to the selected items. With no selection, no key acts. */
export function selectionKey(key: string, selected: number): SelectionAction | null {
  if (selected === 0) return null;
  if (key === "Delete" || key === "Backspace") return "delete";
  if (key === "Escape") return "clear";
  return null;
}

/** Note text resolution: the pixel ratio times the zoom, rounded up to a power of two, between the ratio and 8 (ADR-0060). */
export function textResolution(pixelRatio: number, zoom: number): number {
  const wanted = pixelRatio * Math.max(1, zoom);
  const stepped = 2 ** Math.ceil(Math.log2(wanted) - 1e-9);
  return Math.max(pixelRatio, Math.min(MAX_TEXT_RESOLUTION, stepped));
}

/** Zoom steps for a wheel event: one step per 100 pixels up, clamped to 3 either way. A page counts as the view height (ADR-0058). */
export function wheelSteps(deltaY: number, deltaMode: number, pageHeight = 800): number {
  const scale = deltaMode === DOM_DELTA_LINE ? LINE_DELTA_PIXELS : deltaMode === DOM_DELTA_PAGE ? pageHeight : 1;
  const steps = (-deltaY * scale) / WHEEL_STEP_DELTA;
  return Math.max(-MAX_WHEEL_STEPS, Math.min(MAX_WHEEL_STEPS, steps));
}

/** Dot grid in screen space for the visible part only, so the grid has no edge. */
export function gridLayout(camera: Camera): GridLayout {
  let spacing = GRID_SPACING;
  while (spacing * camera.zoom < MIN_GRID_PIXELS) spacing *= 2;
  const first = worldToScreen(camera, {
    x: Math.floor(camera.x / spacing) * spacing,
    y: Math.floor(camera.y / spacing) * spacing,
  });
  return { spacing, step: spacing * camera.zoom, radius: Math.min(2, Math.max(0.75, camera.zoom)), first };
}

/** Below this many screen pixels on a side, handles would cover too much of an item (ADR-0045). */
export const COMPACT_PIXELS = 48;

/** True when the outline hides its handles, so a press on a small item always reaches the item. */
export function isCompact(box: Pick<EditorBox, "width" | "height">): boolean {
  return box.width < COMPACT_PIXELS || box.height < COMPACT_PIXELS;
}

/** Screen box of the text editor over a note. */
export function editorBox(camera: Camera, note: Pick<Note, "x" | "y" | "w" | "h">): EditorBox {
  const origin = worldToScreen(camera, note);
  return {
    left: origin.x,
    top: origin.y,
    width: note.w * camera.zoom,
    height: note.h * camera.zoom,
    fontSize: NOTE_FONT_SIZE * camera.zoom,
    padding: NOTE_PADDING * camera.zoom,
  };
}

/** Fields that change where an item sits or what holds it, and not how it looks. */
const PLACE_FIELDS = new Set(["x", "y", "z", "group", "locked"]);

/** True when two versions of an item draw the same picture, so a change is a move only (ADR-0092). */
export function sameLook<T extends { id: string }>(a: T, b: T): boolean {
  return sameFields(a, b, (field) => !PLACE_FIELDS.has(field));
}

function sameFields(a: object, b: object, counts: (field: string) => boolean): boolean {
  if (a === b) return true;
  const [before, after] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return Object.keys(after).every((field) => !counts(field) || before[field] === after[field]);
}

/** Ids added, changed, and removed between two lists, in list order. */
export function diffItems<T extends { id: string }>(previous: readonly T[], next: readonly T[]): ItemDiff {
  const before = new Map(previous.map((item) => [item.id, item]));
  const after = new Set(next.map((item) => item.id));
  const diff: ItemDiff = { added: [], changed: [], removed: [] };
  for (const item of next) {
    const old = before.get(item.id);
    if (!old) diff.added.push(item.id);
    else if (!sameFields(old, item, () => true)) diff.changed.push(item.id);
  }
  for (const item of previous) if (!after.has(item.id)) diff.removed.push(item.id);
  return diff;
}
