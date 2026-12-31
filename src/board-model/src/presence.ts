/** Presence: the short-lived state of one person on a board, sent as Yjs awareness (ADR-0008). */
import { POSITION_LIMIT } from "./address.ts";
import { STAMPS, type Stamp } from "./elements.ts";

/** Largest presence state, in bytes of JSON, that sync-server relays. */
export const PRESENCE_MAX_BYTES = 1024;

/** Largest absolute world coordinate a cursor may hold. */
export const CURSOR_LIMIT = POSITION_LIMIT;

/** Longest presence name that peers see. A longer name gets cut (ADR-0084). */
export const MAX_NAME_LENGTH = 64;

/** Longest presence user id. A longer id gives no presence (ADR-0084). */
export const MAX_ID_LENGTH = 128;

/** Longest message beside a pointer. A longer one gets cut (ADR-0132). */
export const MAX_WORDS_LENGTH = 120;

/** User colours. White label text on each has a contrast ratio of at least 4.5. */
export const USER_COLOURS: readonly string[] = [
  "#d62828",
  "#a05a00",
  "#8a6d00",
  "#1f7a70",
  "#1d7a3a",
  "#0077b6",
  "#3a0ca3",
  "#7209b7",
  "#c2185b",
  "#6d4c41",
  "#455a64",
  "#007c8a",
];

export interface Cursor {
  x: number;
  y: number;
}

export interface PresenceUser {
  id: string;
  name: string;
  colour: string;
}

/** The part of the board that a person sees, in world units. */
export interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Presence {
  user: PresenceUser;
  cursor: Cursor | null;
  /** A page from before 0000135 sends no view. */
  view?: View;
  /** The frame around what the person has selected (ADR-0132). */
  area?: View;
  /** A short message that others see beside the pointer for some seconds. */
  words?: string;
  reaction?: Reaction;
}

/** An emoji that rises from the pointer. `at` counts up, so the same emoji twice shows twice. */
export interface Reaction {
  stamp: Stamp;
  at: number;
}

function isCoordinate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= CURSOR_LIMIT;
}

/** Returns the cursor, `null` for no cursor, or `undefined` for a malformed value. */
export function parseCursor(value: unknown): Cursor | null | undefined {
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const { x, y } = value as Record<string, unknown>;
  return isCoordinate(x) && isCoordinate(y) ? { x, y } : undefined;
}

/** Returns the view, or `undefined` for a missing or malformed one. */
export function parseView(value: unknown): View | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { x, y, w, h } = value as Record<string, unknown>;
  return isCoordinate(x) && isCoordinate(y) && isCoordinate(w) && isCoordinate(h) && w > 0 && h > 0 ? { x, y, w, h } : undefined;
}

/** Returns the reaction, or `undefined` for a missing or malformed one. */
export function parseReaction(value: unknown): Reaction | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { stamp, at } = value as Record<string, unknown>;
  const known = STAMPS.find((each) => each === stamp);
  return known && Number.isSafeInteger(at) ? { stamp: known, at: at as number } : undefined;
}

/** The fields that a presence may lack. One without a good value stays out. */
function moreFields(state: Record<string, unknown>): Pick<Presence, "view" | "area" | "words" | "reaction"> {
  const [view, area, reaction] = [parseView(state.view), parseView(state.area), parseReaction(state.reaction)];
  const words = typeof state.words === "string" ? visibleWords(state.words) : "";
  return { ...(view && { view }), ...(area && { area }), ...(words && { words }), ...(reaction && { reaction }) };
}

// Visible text only, as for agent token names (ADR-0052). A name cannot reorder or hide its letters (ADR-0091).
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;

/** Visible text only, cut to a limit, with no surrogate half at its end. */
function visibleText(text: string, limit: number): string {
  return text.replace(HIDDEN_CHARACTERS, "").slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
}

/** The name as others see it. */
export const visibleName = (name: string): string => visibleText(name, MAX_NAME_LENGTH);

/** The words as others see them. Blank words count as none. */
export const visibleWords = (words: string): string => visibleText(words, MAX_WORDS_LENGTH).trim();

/** Picks a stable colour for a user id with a 32-bit FNV-1a hash. */
export function colourForUser(id: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return USER_COLOURS[hash % USER_COLOURS.length] as string;
}

/**
 * Builds the presence that peers see: the given user and colour, plus the cursor.
 * Drops every other field. Returns `undefined` for a state that isn't a plain object, or for a malformed cursor.
 */
export function stampPresence(input: unknown, user: { id: string; name: string }): Presence | undefined {
  // A client may send any JSON value as its state. Only a plain object can carry presence.
  if (typeof input !== "object" || input === null || Array.isArray(input)) return undefined;
  const state = input as Record<string, unknown>;
  const cursor = "cursor" in state ? parseCursor(state.cursor) : null;
  if (cursor === undefined || user.id.length > MAX_ID_LENGTH) return undefined;
  return { user: { id: user.id, name: visibleName(user.name), colour: colourForUser(user.id) }, cursor, ...moreFields(state) };
}

/** Reads a relayed presence state. Returns `undefined` when it lacks a user, a listed colour, or a valid cursor. */
export function readPresence(state: unknown): Presence | undefined {
  if (typeof state !== "object" || state === null) return undefined;
  const { user, cursor } = state as Record<string, unknown>;
  if (typeof user !== "object" || user === null) return undefined;
  const { id, name, colour } = user as Record<string, unknown>;
  if (typeof id !== "string" || typeof name !== "string" || typeof colour !== "string") return undefined;
  if (id.length > MAX_ID_LENGTH) return undefined;
  // Only listed colours reach drawing code (ADR-0051).
  if (!USER_COLOURS.includes(colour)) return undefined;
  const parsed = parseCursor(cursor ?? null);
  if (parsed === undefined) return undefined;
  return { user: { id, name: visibleName(name), colour }, cursor: parsed, ...moreFields(state as Record<string, unknown>) };
}
