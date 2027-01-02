import * as Y from "yjs";
import { ID_PATTERN } from "./address.ts";
import { POSITION_LIMIT } from "./address.ts";
import { visibleName } from "./visible-text.ts";
import { joinTags, tagsOf } from "./tags.ts";

export const NOTES_ROOT = "notes";
export const DEFAULT_WIDTH = 200;
export const DEFAULT_HEIGHT = 120;
export const DEFAULT_COLOUR = "#ffe58a";
export const MIN_SIZE = 40;
export const MAX_SIZE = 2000;
export const MAX_TEXT_LENGTH = 2000;
export const MAX_CODE_TEXT = 10_000;
/** The longest document (ADR-0149). */
export const MAX_DOC_TEXT = 50_000;

export const COLOUR_PATTERN = /^#[0-9a-f]{6}$/;
const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
const ID_LENGTH = 21;

export class BoardModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BoardModelError";
  }
}

export interface Note {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  colour: string;
  /** Height in the stack. Absent at the lowest level, as in boards from before ADR-0112. */
  z?: number;
  /** The id that ties grouped items together. Absent outside a group. */
  group?: string;
  /** True while nobody can move or change the note. */
  locked?: boolean;
  /** Text size in world units. Absent at the default of 14. */
  fontSize?: number;
  /** The mark of its writer, from private writing only (ADR-0117). */
  by?: string;
  /** Up to 5 tags with commas between them. Absent without one (ADR-0135). */
  tags?: string;
  /** The name of the person who wrote it. Absent when nobody signed it (ADR-0135). */
  author?: string;
  /** The accounts of the people whom the text names, with a space between them (ADR-0148). */
  named?: string;
  /** The id of its layer. Absent without one. */
  layer?: string;
}

export interface NewNote {
  x: number;
  y: number;
  w?: number;
  h?: number;
  text?: string;
  colour?: string;
  id?: string;
  z?: number;
  group?: string;
  locked?: boolean;
  fontSize?: number;
  /** Who wrote it, during private writing only (ADR-0117). */
  by?: string;
  tags?: string;
  author?: string;
  named?: string;
  /** The id of its layer. Absent without one. */
  layer?: string;
}

/** Up to 10 accounts with a space between them. */
const ACCOUNTS = /^(?:[\w:.-]{1,64}(?: [\w:.-]{1,64}){0,9})?$/;
export const isAccounts = (value: unknown): value is string => typeof value === "string" && ACCOUNTS.test(value);

/** The optional fields, with the value that stays out of the store. */
export const EXTRAS = {
  z: { ok: (value: unknown) => isFiniteNumber(value) && Math.abs(value) <= 1e12, fallback: 0 },
  group: { ok: (value: unknown) => typeof value === "string" && ID_PATTERN.test(value), fallback: "" },
  locked: { ok: (value: unknown) => typeof value === "boolean", fallback: false },
  by: { ok: (value: unknown) => typeof value === "string" && ID_PATTERN.test(value), fallback: "" },
  fontSize: { ok: (value: unknown) => isFiniteNumber(value) && value >= 6 && value <= 400, fallback: 14 },
  tags: { ok: (value: unknown) => typeof value === "string" && joinTags(tagsOf(value)) === value, fallback: "" },
  author: { ok: (value: unknown) => typeof value === "string" && visibleName(value) === value, fallback: "" },
  layer: { ok: (value: unknown) => value === "" || (typeof value === "string" && ID_PATTERN.test(value)), fallback: "" },
  named: { ok: isAccounts, fallback: "" },
} as const;
export const EXTRA_FIELDS = Object.keys(EXTRAS) as (keyof typeof EXTRAS)[];

/** The rules of the fields that a group edit may change on a note. The items module adds the rest. */
export const NOTE_RULES = {
  x: { ok: isPosition },
  y: { ok: isPosition },
  w: { ok: isSize },
  h: { ok: isSize },
  colour: { ok: (value: unknown) => typeof value === "string" && COLOUR_PATTERN.test(value) },
  fontSize: EXTRAS.fontSize,
  tags: EXTRAS.tags,
  author: EXTRAS.author,
};

/** The optional fields of `source` that are valid and differ from their fallback. */
function extrasOf(read: (field: string) => unknown): Partial<Note> {
  const entries = EXTRA_FIELDS.map((field) => [field, read(field)] as const);
  return Object.fromEntries(entries.filter(([field, value]) => EXTRAS[field].ok(value) && value !== EXTRAS[field].fallback));
}

function notesRoot(doc: Y.Doc): Y.Map<Y.Map<unknown>> {
  return doc.getMap<Y.Map<unknown>>(NOTES_ROOT);
}

export function generateId(): string {
  const bytes = new Uint8Array(ID_LENGTH);
  globalThis.crypto.getRandomValues(bytes);
  let id = "";
  for (const byte of bytes) {
    id += ID_ALPHABET.charAt(byte % ID_ALPHABET.length);
  }
  return id;
}

function isSize(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= MIN_SIZE && value <= MAX_SIZE;
}

function isFiniteNumber(value: unknown): value is number {
  return Number.isFinite(value);
}

function isPosition(value: unknown): value is number {
  return isFiniteNumber(value) && Math.abs(value) <= POSITION_LIMIT;
}

function assertPosition(x: number, y: number): void {
  if (!isPosition(x) || !isPosition(y)) {
    throw new BoardModelError(`x and y must be finite numbers from -${POSITION_LIMIT} to ${POSITION_LIMIT}`);
  }
}

/**
 * Throws for text past the limit. Concurrent edits can merge a note past it, so `allowed` lets an
 * edit keep that length without growing it (ADR-0043).
 */
function assertText(text: string, allowed = MAX_TEXT_LENGTH, most = MAX_TEXT_LENGTH): void {
  const limit = Math.max(most, allowed);
  if (text.length > limit) {
    throw new BoardModelError(`text exceeds ${limit} characters`);
  }
}

/**
 * Turns each lone surrogate into U+FFFD. Yjs sends text as UTF-8, which does the same on the
 * wire only, so a writer that stores the raw text would read differently from its peers (ADR-0033).
 */
export function wellFormed(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (isHighSurrogate(code) && isLowSurrogate(text.charCodeAt(i + 1))) {
      out += text.slice(i, i + 2);
      i++;
    } else {
      out += isHighSurrogate(code) || isLowSurrogate(code) ? "\ufffd" : text[i];
    }
  }
  return out;
}

/** True only for a `Y.Text` itself. A subclass such as `Y.XmlText` writes markup in `toString()` (ADR-0033). */
export function isNoteText(value: unknown): value is Y.Text {
  return value instanceof Y.Text && value.constructor === Y.Text;
}

/** True if the text holds only strings and format marks. Each embed takes an index that `toString()` skips. */
function isPlain(text: Y.Text): boolean {
  return text.length === text.toJSON().length;
}

/** Writes `text` over the whole of `ytext`, which drops any embed (ADR-0033). */
function replaceAll(doc: Y.Doc, ytext: Y.Text, text: string): void {
  doc.transact(() => {
    ytext.delete(0, ytext.length);
    if (text.length > 0) ytext.insert(0, text);
  });
}

/** The map of a note, or of any other element, that holds live text. */
/** The longest text of the object. A code block and a document hold more than the others. */
const limitOf = (host: Y.Map<unknown>): number => ({ code: MAX_CODE_TEXT, doc: MAX_DOC_TEXT })[String(host.get("kind"))] ?? MAX_TEXT_LENGTH;

function textHost(doc: Y.Doc, id: string): Y.Map<unknown> {
  const element = doc.getMap<unknown>("elements").get(id);
  return element instanceof Y.Map ? (element as Y.Map<unknown>) : getNote(doc, id);
}

function getNote(doc: Y.Doc, id: string): Y.Map<unknown> {
  const note = notesRoot(doc).get(id);
  if (!(note instanceof Y.Map)) {
    throw new BoardModelError(`note not found: ${id}`);
  }
  return note;
}

/** Throws unless every field of a whole note fits the schema (ADR-0092). */
export function assertNote({ id, x, y, w, h, text, colour }: Note): void {
  assertPosition(x, y);
  if (!isSize(w) || !isSize(h)) {
    throw new BoardModelError(`w and h must be finite numbers from ${MIN_SIZE} to ${MAX_SIZE}`);
  }
  assertText(text);
  if (!COLOUR_PATTERN.test(colour)) {
    throw new BoardModelError("colour must match ^#[0-9a-f]{6}$");
  }
  if (!ID_PATTERN.test(id)) {
    throw new BoardModelError("id must be 1 to 64 characters of A-Z a-z 0-9 _ -");
  }
}

export function createNote(doc: Y.Doc, input: NewNote): string {
  const w = input.w ?? DEFAULT_WIDTH;
  const h = input.h ?? DEFAULT_HEIGHT;
  const text = wellFormed(input.text ?? "");
  const colour = input.colour ?? DEFAULT_COLOUR;
  const id = input.id ?? generateId();

  assertNote({ id, x: input.x, y: input.y, w, h, text, colour });
  const extras = extrasOf((field) => input[field as keyof NewNote]);
  if (notesRoot(doc).has(id)) {
    throw new BoardModelError(`note already exists: ${id}`);
  }

  doc.transact(() => {
    const note = new Y.Map<unknown>();
    note.set("x", input.x);
    note.set("y", input.y);
    note.set("w", w);
    note.set("h", h);
    note.set("colour", colour);
    note.set("text", new Y.Text(text));
    for (const [field, value] of Object.entries(extras)) note.set(field, value);
    notesRoot(doc).set(id, note);
  });
  return id;
}

export function moveNote(doc: Y.Doc, id: string, x: number, y: number): void {
  assertPosition(x, y);
  const note = getNote(doc, id);
  doc.transact(() => {
    note.set("x", x);
    note.set("y", y);
  });
}

export function setNoteText(doc: Y.Doc, id: string, input: string): void {
  const note = getNote(doc, id);
  if (!isNoteText(note.get("text"))) {
    throw new BoardModelError(`note has no text field: ${id}`);
  }
  setTextOf(doc, note, "text", input);
}

/** Writes the changed middle part of a live text. Returns false when nothing changed. A lost text starts again. */
export function setTextOf(doc: Y.Doc, map: Y.Map<unknown>, field: string, input: string, limit = MAX_TEXT_LENGTH): boolean {
  const text = wellFormed(input);
  const current = map.get(field);
  if (!isNoteText(current)) {
    assertText(text, limit);
    map.set(field, new Y.Text(text));
    return true;
  }
  assertText(text, Math.max(limit, current.toJSON().length));
  // An embed goes even when the visible text matches (ADR-0033, ADR-0043).
  if (!isPlain(current)) {
    replaceAll(doc, current, text);
    return true;
  }
  // Apply only the changed middle part, so concurrent edits on other parts merge.
  const change = changedRange(current.toJSON(), text);
  if (!change) return false;
  doc.transact(() => {
    if (change.oldEnd > change.start) current.delete(change.start, change.oldEnd - change.start);
    if (change.newEnd > change.start) current.insert(change.start, text.slice(change.start, change.newEnd));
  });
  return true;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * The middle part that differs between two texts, or null when they match. Both ends fall between
 * whole characters, because Yjs stores each half of a split surrogate pair as U+FFFD (ADR-0026).
 */
export function changedRange(before: string, after: string): { start: number; oldEnd: number; newEnd: number } | null {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  if (start > 0 && isHighSurrogate(before.charCodeAt(start - 1))) start--;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  if (oldEnd < before.length && isLowSurrogate(before.charCodeAt(oldEnd))) {
    oldEnd++;
    newEnd++;
  }
  if (oldEnd === start && newEnd === start) return null;
  return { start, oldEnd, newEnd };
}

/** Cuts text to the limit without leaving the high half of a pair at the end. */
export function cutText(text: string, limit = MAX_TEXT_LENGTH): string {
  if (text.length <= limit) return text;
  const end = isHighSurrogate(text.charCodeAt(limit - 1)) ? limit - 1 : limit;
  return text.slice(0, end);
}

/**
 * Removes a note from the board (ADR-0019). Returns false when no note has the id,
 * for example because another person deleted it first. Then it writes nothing.
 */
export function deleteNote(doc: Y.Doc, id: string): boolean {
  const root = notesRoot(doc);
  if (!root.has(id)) return false;
  doc.transact(() => root.delete(id));
  return true;
}

export function readNote(id: string, note: Y.Map<unknown>): Note | undefined {
  const x = note.get("x");
  const y = note.get("y");
  const w = note.get("w");
  const h = note.get("h");
  const colour = note.get("colour");
  const text = note.get("text");
  if (!ID_PATTERN.test(id)) return undefined;
  if (!isPosition(x) || !isPosition(y)) return undefined;
  if (!isSize(w) || !isSize(h)) return undefined;
  if (typeof colour !== "string" || !COLOUR_PATTERN.test(colour)) return undefined;
  if (!isNoteText(text)) return undefined;
  // Concurrent edits can merge past the limit, so the reader cuts the text.
  return { id, x, y, w, h, text: cutText(text.toJSON()), colour, ...extrasOf((field) => note.get(field)) };
}

export function listNotes(doc: Y.Doc): Note[] {
  const notes: Note[] = [];
  notesRoot(doc).forEach((value, id) => {
    if (!(value instanceof Y.Map)) return;
    const note = readNote(id, value);
    if (note) notes.push(note);
  });
  return notes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** One editor session on a note's text (ADR-0026). */
export interface TextEdit {
  /** The note text when the edit began. */
  readonly text: string;
  /**
   * Writes only the range where `next` differs from `text`, mapped onto the current text, so
   * concurrent edits elsewhere survive. Returns false when the note or its text is gone.
   */
  commit(next: string): boolean;
}

/**
 * The text with CR and CRLF as LF, as a textarea gives it back, and the start index in `text` of
 * each index in the result, plus its end (ADR-0043).
 */
function textareaForm(text: string): { form: string; origin: number[] } {
  let form = "";
  const origin: number[] = [];
  for (let index = 0; index < text.length; index++) {
    origin.push(index);
    if (text[index] === "\r") {
      form += "\n";
      if (text[index + 1] === "\n") index++;
    } else {
      form += text[index];
    }
  }
  origin.push(text.length);
  return { form, origin };
}

/** One run of visible characters in a text: its first index and the id of its first character. */
interface ItemRun {
  index: number;
  client: number;
  clock: number;
  length: number;
}

/**
 * Records the text's runs in one walk, so an edit start costs one pass over the items (ADR-0043).
 * `Y.createRelativePositionFromTypeIndex` walks from the start on each call.
 */
export function itemRuns(ytext: Y.Text): ItemRun[] {
  const runs: ItemRun[] = [];
  let index = 0;
  for (let item = ytext._start; item !== null; item = item.right) {
    if (item.deleted || !item.countable) continue;
    runs.push({ index, client: item.id.client, clock: item.id.clock, length: item.length });
    index += item.length;
  }
  return runs;
}

/** The anchor at `index`, as `Y.createRelativePositionFromTypeIndex` would make it when the runs were recorded. */
export function anchorAt(ytext: Y.Text, runs: ItemRun[], index: number, assoc: 0 | -1): Y.RelativePosition {
  const typeAnchor = Y.createRelativePositionFromTypeIndex(ytext, 0, -1);
  const at = assoc < 0 ? index - 1 : index;
  let low = 0;
  let high = runs.length - 1;
  while (at >= 0 && low <= high) {
    const middle = (low + high) >> 1;
    const run = runs[middle] as ItemRun;
    if (at < run.index) high = middle - 1;
    else if (at >= run.index + run.length) low = middle + 1;
    else return new Y.RelativePosition(typeAnchor.type, typeAnchor.tname, Y.createID(run.client, run.clock + at - run.index), assoc);
  }
  return new Y.RelativePosition(typeAnchor.type, typeAnchor.tname, null, assoc);
}

/**
 * The live text of an object, for an editor that writes each key at once (ADR-0149). Its lines end with one sign alone,
 * and it holds no embeds, so the places of the editor are those of the text. Undefined when the object is gone.
 */
export function liveTextOf(doc: Y.Doc, id: string): Y.Text | undefined {
  const host = doc.getMap("elements").get(id);
  const ytext = host instanceof Y.Map ? (host as Y.Map<unknown>).get("text") : undefined;
  if (!isNoteText(ytext)) return undefined;
  const text = ytext.toJSON().replace(/\r\n?/g, "\n");
  if (!isPlain(ytext) || text !== ytext.toJSON()) replaceAll(doc, ytext, text);
  return ytext;
}

export function beginTextEdit(doc: Y.Doc, id: string): TextEdit {
  const host = textHost(doc, id);
  const ytext = host.get("text");
  if (!isNoteText(ytext)) throw new BoardModelError(`note has no text field: ${id}`);
  const text = ytext.toJSON();
  const plain = isPlain(ytext);
  // A range start anchors to the character on its right, and a range end to the one on its left.
  // Remote inserts at either edge then stay outside the range.
  const runs = plain ? itemRuns(ytext) : [];
  const { form, origin } = textareaForm(text);
  let used = false;
  return {
    text,
    commit(input) {
      // A second commit would apply the same range again and double the text (ADR-0043).
      if (used) return false;
      used = true;
      const next = wellFormed(input);
      assertText(next, text.length, limitOf(host));
      // A deleted host leaves its root, and a rebuilt one holds another text.
      const live = notesRoot(doc).get(id) ?? doc.getMap("elements").get(id);
      if (live !== host || host.get("text") !== ytext) return false;
      const change = changedRange(form, next);
      if (!change) return true;
      // String offsets miss Yjs indexes past an embed, so a text with one takes a whole replace.
      if (!plain || !isPlain(ytext)) {
        replaceAll(doc, ytext, next);
        return true;
      }
      // The range maps back onto the start text, so line ends outside it keep their CR.
      const startAt = origin[change.start] as number;
      const endAt = origin[change.oldEnd] as number;
      const from = Y.createAbsolutePositionFromRelativePosition(anchorAt(ytext, runs, startAt, 0), doc);
      const to = Y.createAbsolutePositionFromRelativePosition(anchorAt(ytext, runs, endAt, -1), doc);
      // The guard above proves the anchors sit in this text, so only a missing anchor remains.
      if (!from || !to) return false;
      const start = from.index;
      const end = Math.max(start, to.index);
      doc.transact(() => {
        if (end > start) ytext.delete(start, end - start);
        if (change.newEnd > change.start) ytext.insert(start, next.slice(change.start, change.newEnd));
      });
      return true;
    },
  };
}
