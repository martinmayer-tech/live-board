import { MAX_CODE_LENGTH, MAX_DOC_TEXT, MAX_LINK_TITLE, MAX_MEDIA_NAME, MAX_TABLE_TEXT, MAX_TEXT_LENGTH, cellsOf, plainDoc, plainText, type BoardItem, type ItemPatch } from "board-model";
import { STATUS_LOOK } from "./card-layout.ts";
import { NO_PICTURE } from "./board-pictures.ts";
import { HIDDEN_TEXT } from "./board-session.ts";

/** Text without case and accents, so "cafe" finds "Café". */
export const plain = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** The words that a person can look for in an object. */
function wordsOf(item: BoardItem): string {
  if (item.kind === "image") return item.alt;
  if (item.kind === "ink" || item.kind === "stamp") return "";
  if (item.kind === "icon") return item.name;
  if (item.kind === "web") return item.title === HIDDEN_TEXT && !item.url ? "" : [item.title, item.about, item.site, item.url].join("\n");
  if (item.kind === "media") return item.file === NO_PICTURE ? "" : item.name;
  if (item.kind === "table") return cellsOf(item.cells).flatMap((row) => row.map(plainText)).join("\n");
  // The words of a covered note stay secret, and so does the cover.
  return item.locked && item.text === HIDDEN_TEXT ? "" : [item.kind === "doc" ? plainDoc(item.text) : plainText(item.text), item.text, ...(item.kind === "note" ? [item.tags, item.author] : []), ...(item.kind === "card" ? [item.person, STATUS_LOOK[item.status].label, item.tags, item.steps] : [])].join("\n");
}

/** The objects that hold the words, in reading order. */
export function findItems(items: readonly BoardItem[], query: string): BoardItem[] {
  const wanted = plain(query);
  if (!wanted) return [];
  return items.filter((item) => plain(wordsOf(item)).includes(wanted)).sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Where the words stand in a text, whatever their case. */
function placesOf(text: string, words: string): number[] {
  const wanted = words.trim();
  // A letter such as İ grows when it changes its case, and the places after it would move.
  const lower = (value: string) => [...value].map((letter) => (letter.toLowerCase().length === letter.length ? letter.toLowerCase() : letter)).join("");
  const [inside, sought] = [lower(text), lower(wanted)];
  const places: number[] = [];
  for (let at = sought ? inside.indexOf(sought) : -1; at >= 0; at = inside.indexOf(sought, at + sought.length)) places.push(at);
  return places;
}

/** The text of an object that a person can write over, with its field and its limit. */
function bodyOf(item: BoardItem): { field: string; text: string; most: number } | undefined {
  if (item.locked || item.kind === "ink" || item.kind === "stamp" || item.kind === "icon") return undefined;
  if (item.kind === "image") return { field: "alt", text: item.alt, most: MAX_TEXT_LENGTH };
  if (item.kind === "web") return { field: "title", text: item.title, most: MAX_LINK_TITLE };
  if (item.kind === "media") return { field: "name", text: item.name, most: MAX_MEDIA_NAME };
  if (item.kind === "table") return { field: "cells", text: item.cells, most: MAX_TABLE_TEXT };
  return { field: "text", text: item.text, most: item.kind === "doc" ? MAX_DOC_TEXT : item.kind === "code" ? MAX_CODE_LENGTH : MAX_TEXT_LENGTH };
}

/** The change that puts other words in place of the found ones. Undefined for an object without them, or without room (ADR-0152). */
export function replaceIn(item: BoardItem, words: string, next: string): ItemPatch | undefined {
  const body = bodyOf(item);
  const places = body ? placesOf(body.text, words) : [];
  if (!body || places.length === 0) return undefined;
  const { length } = words.trim();
  const text = places.map((at, i) => body.text.slice(i ? (places[i - 1] as number) + length : 0, at) + next).join("") + body.text.slice((places.at(-1) as number) + length);
  return text.length > body.most ? undefined : { [body.field]: text };
}
