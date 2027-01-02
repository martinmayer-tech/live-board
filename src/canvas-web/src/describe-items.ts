import { cellsOf, clockOf, docTitle, plainText, siteOf, tagsOf, type BoardItem, type ItemKind } from "board-model";
import { STATUS_LOOK, dayText, effortText, isLate, stepsText } from "./card-layout.ts";
import { LANGUAGE_NAMES } from "./code-layout.ts";
import { SHAPE_LABELS } from "./shape-labels.ts";

const NAMES: Readonly<Record<ItemKind, string>> = {
  note: "Sticky note", shape: "Shape", text: "Text", frame: "Frame", ink: "Drawing", stamp: "Stamp", image: "Picture", connector: "Connector", table: "Table", card: "Task", code: "Code", icon: "Icon", doc: "Document", web: "Web page", media: "Video",
};
const MAX_WORDS = 120;

const short = (words: string): string => (words.length > MAX_WORDS ? `${words.slice(0, MAX_WORDS)}...` : words);
/** What a person calls an object. */
export const kindOf = (item: BoardItem): string => (item.kind === "shape" ? SHAPE_LABELS[item.shape] : item.kind === "media" && item.type === "sound" ? "Sound" : NAMES[item.kind]);

function wordsOf(item: BoardItem): string {
  if (item.kind === "table") return short(cellsOf(item.cells).map((row) => row.map(plainText).join(", ")).join(". "));
  if (item.kind === "web") return short(item.title || item.url);
  if (item.kind === "media") return short(item.name);
  const words = item.kind === "stamp" ? item.stamp : item.kind === "image" ? item.alt : item.kind === "ink" ? "" : item.kind === "icon" ? item.name : item.kind === "code" ? item.text : item.kind === "doc" ? docTitle(item.text) : plainText(item.text);
  return short(words);
}

/** What a task or a table says beside its words. */
function factsOf(item: BoardItem): (string | false)[] {
  if (item.kind === "card") return [STATUS_LOOK[item.status].label, item.person && `For ${item.person}`, item.due && `Due ${dayText(item.due, undefined, "long")}${isLate(item) ? ", late" : ""}`, item.start && `Starts ${dayText(item.start, undefined, "long")}`, item.effort > 0 && effortText(item.effort), item.steps && stepsText(item.steps), item.tags && `Tags: ${tagsOf(item.tags).join(", ")}`];
  if (item.kind === "code") return [LANGUAGE_NAMES[item.language]];
  if (item.kind === "web") return [item.title !== "" && siteOf(item.url)];
  if (item.kind === "media") return [item.seconds > 0 && `Plays ${clockOf(item.seconds)}`];
  if (item.kind !== "table") return [];
  const rows = cellsOf(item.cells);
  return [`${rows.length} rows and ${(rows[0] as string[]).length} columns`];
}

const nameOf = (item: BoardItem): string => [kindOf(item), wordsOf(item)].filter(Boolean).join(": ");

/** Says what is selected, for a person who can't see the board. */
export function describeSelection(selected: readonly BoardItem[], items: readonly BoardItem[]): string {
  const [item, more] = selected;
  if (!item) return "Nothing selected";
  if (more) return `${selected.length} objects selected`;
  const ends = item.kind === "connector" ? [item.from, item.to] : [];
  const [from, to] = ends.map((id) => items.find((other) => other.id === id));
  const path = [from && `from ${nameOf(from)}`, to && `to ${nameOf(to)}`].filter(Boolean).join(" ");
  const note = item.kind === "note" ? [item.tags && `Tags: ${tagsOf(item.tags).join(", ")}`, item.author && `Written by ${item.author}`] : [];
  return [nameOf(item), path, ...note, ...factsOf(item), item.locked && "Locked"].filter(Boolean).join(". ");
}
