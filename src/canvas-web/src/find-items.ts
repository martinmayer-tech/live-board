import { cellsOf, plainDoc, plainText, type BoardItem } from "board-model";
import { STATUS_LOOK } from "./card-layout.ts";
import { HIDDEN_TEXT } from "./board-session.ts";

/** Text without case and accents, so "cafe" finds "Café". */
const plain = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** The words that a person can look for in an object. */
function wordsOf(item: BoardItem): string {
  if (item.kind === "image") return item.alt;
  if (item.kind === "ink" || item.kind === "stamp") return "";
  if (item.kind === "icon") return item.name;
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
