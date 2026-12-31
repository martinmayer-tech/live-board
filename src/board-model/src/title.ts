import type * as Y from "yjs";

/** What the board knows about itself, apart from its objects. */
export const META_ROOT = "meta";
export const MAX_TITLE_LENGTH = 100;
const TITLE_KEY = "title";
// Visible text only, so a title can't reorder or hide its letters in a list of boards.
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;

const clean = (title: string): string => title.replace(HIDDEN_CHARACTERS, "").trim().slice(0, MAX_TITLE_LENGTH).replace(/[\uD800-\uDBFF]$/, "");

/** The title of the board, or "" for a board without one (ADR-0121). */
export function readTitle(doc: Y.Doc): string {
  const title = doc.getMap(META_ROOT).get(TITLE_KEY);
  return typeof title === "string" ? clean(title) : "";
}

export function setTitle(doc: Y.Doc, title: string): void {
  if (clean(title) !== readTitle(doc)) doc.getMap(META_ROOT).set(TITLE_KEY, clean(title));
}
