import * as Y from "yjs";
import type { BoardItem } from "./items.ts";
import { ID_PATTERN } from "./address.ts";
import { MAX_TEXT_LENGTH, generateId, wellFormed } from "./notes.ts";
import { POSITION_LIMIT } from "./address.ts";
import { MAX_ID_LENGTH } from "./presence.ts";
import { visibleName } from "./visible-text.ts";

/** Threads of comments, pinned to a place or to an object (ADR-0119). */
export const COMMENTS_ROOT = "comments";
export const MAX_COMMENT_LENGTH = Math.min(2000, MAX_TEXT_LENGTH);
/** The most messages that a page reads from one thread. */
export const MAX_THREAD_LENGTH = 500;

/** The most people that one message names. */
export const MAX_MENTIONS = 10;

export interface Author {
  id: string;
  name: string;
}
export interface Message {
  id: string;
  author: Author;
  text: string;
  /** The people that the text names after an `@` (ADR-0137). Missing when it names nobody. */
  to?: Author[];
  /** Milliseconds since 1970, by the clock of the writer. */
  at: number;
}
/** A place on the board. With `on`, the numbers count from the top left corner of that object. */
export interface Pin {
  x: number;
  y: number;
  on: string;
}
export interface Thread extends Pin {
  id: string;
  resolved: boolean;
  messages: Message[];
}

const root = (doc: Y.Doc): Y.Map<unknown> => doc.getMap<unknown>(COMMENTS_ROOT);
const isPlace = (value: unknown): value is number => typeof value === "number" && Math.abs(value) <= POSITION_LIMIT;

function readPerson(value: unknown): Author | undefined {
  const { id, name } = (value ?? {}) as Record<string, unknown>;
  return typeof id === "string" && id.length <= MAX_ID_LENGTH && typeof name === "string" ? { id, name: visibleName(name) } : undefined;
}

/** The field `to` for people, or nothing when there are none. */
function naming(people: unknown): { to?: Author[] } {
  if (!Array.isArray(people)) return {};
  const to = people.slice(0, MAX_MENTIONS).flatMap((person) => readPerson(person) ?? []);
  return to.length ? { to } : {};
}

function readMessage(value: unknown): Message | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { id, author, text, at, to } = value as Record<string, unknown>;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) return undefined;
  const writer = readPerson(author);
  if (!writer) return undefined;
  if (typeof text !== "string" || typeof at !== "number" || !(at >= 0 && at <= 8.64e15)) return undefined;
  return { id, author: writer, text: wellFormed(text.slice(0, MAX_COMMENT_LENGTH)), ...naming(to), at };
}

function readThread(id: string, value: unknown): Thread | undefined {
  if (!(value instanceof Y.Map) || !ID_PATTERN.test(id)) return undefined;
  const [x, y, on, list] = [value.get("x"), value.get("y"), value.get("on"), value.get("messages")] as unknown[];
  if (!isPlace(x) || !isPlace(y) || !(list instanceof Y.Array)) return undefined;
  const messages = (list.slice(0, MAX_THREAD_LENGTH) as unknown[]).flatMap((entry) => readMessage(entry) ?? []);
  if (messages.length === 0) return undefined;
  return { id, x, y, on: typeof on === "string" && ID_PATTERN.test(on) ? on : "", resolved: value.get("resolved") === true, messages };
}

/** Every thread that a page can show, from the oldest to the newest. */
export function listThreads(doc: Y.Doc): Thread[] {
  const threads = [...root(doc).entries()].flatMap(([id, value]) => readThread(id, value) ?? []);
  const start = (thread: Thread) => thread.messages[0]?.at ?? 0;
  return threads.sort((a, b) => start(a) - start(b) || (a.id < b.id ? -1 : 1));
}

function message(author: Author, text: string, at: number, to: readonly Author[]): Message | undefined {
  const words = wellFormed(text.trim().slice(0, MAX_COMMENT_LENGTH));
  return words ? { id: generateId(), author: { id: author.id.slice(0, MAX_ID_LENGTH), name: visibleName(author.name) }, text: words, ...naming(to), at } : undefined;
}

/** Starts a thread. Returns its id, or `""` for an empty text. */
export function startThread(doc: Y.Doc, pin: Pin, author: Author, text: string, at: number, to: readonly Author[] = []): string {
  const first = message(author, text, at, to);
  if (!first) return "";
  const id = generateId();
  doc.transact(() => {
    const thread = new Y.Map<unknown>();
    root(doc).set(id, thread);
    for (const [field, value] of Object.entries(pin)) thread.set(field, value);
    thread.set("messages", Y.Array.from([first]));
  });
  return id;
}

function threadMap(doc: Y.Doc, id: string): Y.Map<unknown> | undefined {
  const thread = root(doc).get(id);
  return thread instanceof Y.Map ? (thread as Y.Map<unknown>) : undefined;
}

/** Adds an answer, and opens a resolved thread again. */
export function reply(doc: Y.Doc, id: string, author: Author, text: string, at: number, to: readonly Author[] = []): boolean {
  const [thread, next] = [threadMap(doc, id), message(author, text, at, to)];
  const list = thread?.get("messages");
  if (!thread || !next || !(list instanceof Y.Array)) return false;
  doc.transact(() => {
    list.push([next]);
    if (thread.get("resolved") === true) thread.delete("resolved");
  });
  return true;
}

export function resolveThread(doc: Y.Doc, id: string, resolved: boolean): void {
  const thread = threadMap(doc, id);
  if (!thread) return;
  if (resolved) thread.set("resolved", true);
  else thread.delete("resolved");
}

/** Removes one message. The last one takes its thread along. */
export function deleteMessage(doc: Y.Doc, id: string, messageId: string): void {
  const list = threadMap(doc, id)?.get("messages");
  if (!(list instanceof Y.Array)) return;
  const at = (list.toArray() as unknown[]).findIndex((entry) => readMessage(entry)?.id === messageId);
  if (at < 0) return;
  doc.transact(() => {
    list.delete(at);
    if (list.length === 0) root(doc).delete(id);
  });
}

export function deleteThread(doc: Y.Doc, id: string): void {
  root(doc).delete(id);
}

/** Where a thread is on the board now. A thread whose object is gone has no place until it settles. */
export function placeOf(pin: Pin, items: ReadonlyMap<string, { x: number; y: number }>): { x: number; y: number } | undefined {
  if (!pin.on) return { x: pin.x, y: pin.y };
  const item = items.get(pin.on);
  return item && { x: item.x + pin.x, y: item.y + pin.y };
}

/** Lets threads rest where they are, before their objects go. */
export function settleThreads(doc: Y.Doc, gone: ReadonlySet<string>, items: readonly BoardItem[]): void {
  const places = new Map(items.map((item) => [item.id, item]));
  for (const thread of listThreads(doc)) {
    const at = gone.has(thread.on) ? placeOf(thread, places) : undefined;
    const map = threadMap(doc, thread.id);
    if (!at || !map) continue;
    map.set("x", at.x);
    map.set("y", at.y);
    map.set("on", "");
  }
}

/** Copies the threads into a rebuilt board (ADR-0078). */
export function copyComments(from: Y.Doc, to: Y.Doc): void {
  for (const { id, x, y, on, resolved, messages } of listThreads(from)) {
    const thread = new Y.Map<unknown>();
    root(to).set(id, thread);
    for (const [field, value] of Object.entries({ x, y, on, ...(resolved ? { resolved } : {}) })) thread.set(field, value);
    thread.set("messages", Y.Array.from(messages));
  }
}
