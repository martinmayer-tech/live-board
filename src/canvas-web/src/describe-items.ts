import { plainText, tagsOf, type BoardItem, type ItemKind } from "board-model";
import { SHAPE_LABELS } from "./shape-labels.ts";

const NAMES: Readonly<Record<ItemKind, string>> = {
  note: "Sticky note", shape: "Shape", text: "Text", frame: "Frame", ink: "Drawing", stamp: "Stamp", image: "Picture", connector: "Connector",
};
const MAX_WORDS = 120;

const kindOf = (item: BoardItem): string => (item.kind === "shape" ? SHAPE_LABELS[item.shape] : NAMES[item.kind]);

function wordsOf(item: BoardItem): string {
  const words = item.kind === "stamp" ? item.stamp : item.kind === "image" ? item.alt : item.kind === "ink" ? "" : plainText(item.text);
  return words.length > MAX_WORDS ? `${words.slice(0, MAX_WORDS)}...` : words;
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
  return [nameOf(item), path, ...note, item.locked && "Locked"].filter(Boolean).join(". ");
}
