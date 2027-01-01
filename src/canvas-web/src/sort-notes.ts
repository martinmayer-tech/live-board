import { tagsOf, type BoardItem } from "board-model";
import { unionOf, type Boxed, type Moves } from "./geometry.ts";

/** What one press sorts notes by (ADR-0138). */
export type NoteOrder = "colour" | "tag" | "writer" | "votes";
type Note = Extract<BoardItem, { kind: "note" }>;

const GAP = 24;
const GROUP_GAP = 72;

/** Places boxes in rows, in the order given. */
function grid(boxes: readonly Boxed[], x: number, y: number, columns: number): { moves: Moves; w: number } {
  const cellW = Math.max(...boxes.map((box) => box.w)) + GAP;
  const cellH = Math.max(...boxes.map((box) => box.h)) + GAP;
  const moves: Moves = new Map(boxes.map((box, i) => [box.id, { x: x + (i % columns) * cellW, y: y + Math.floor(i / columns) * cellH }]));
  return { moves, w: Math.min(columns, boxes.length) * cellW - GAP };
}

/** Puts notes with the same colour, tag, or writer together, side by side. By votes, they form one grid with the most votes first. */
export function sortNotes(notes: readonly Note[], by: NoteOrder, votes: ReadonlyMap<string, number>): Moves {
  const all = unionOf(notes);
  if (!all) return new Map();
  const read = [...notes].sort((a, b) => a.x - b.x || a.y - b.y);
  if (by === "votes") {
    const count = (note: Note) => votes.get(note.id) ?? 0;
    return grid(read.sort((a, b) => count(b) - count(a)), all.x, all.y, Math.ceil(Math.sqrt(notes.length))).moves;
  }
  const nameOf = (note: Note) => (by === "colour" ? note.colour : by === "writer" ? note.author : (tagsOf(note.tags)[0] ?? ""));
  const groups = new Map<string, Note[]>();
  for (const note of read) groups.set(nameOf(note), [...(groups.get(nameOf(note)) ?? []), note]);
  // Notes with no tag or no writer come last.
  const names = [...groups.keys()].sort((a, b) => Number(a === "") - Number(b === "") || (by === "colour" ? 0 : a.localeCompare(b)));
  const moves: Moves = new Map();
  let { x } = all;
  for (const name of names) {
    const group = groups.get(name) as Note[];
    const block = grid(group, x, all.y, Math.max(1, Math.round(Math.sqrt(group.length / 2))));
    for (const [id, move] of block.moves) moves.set(id, move);
    x += block.w + GROUP_GAP;
  }
  return moves;
}
