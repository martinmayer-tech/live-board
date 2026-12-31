import * as Y from "yjs";
import { MAX_ELEMENT_SIZE, elementsRoot } from "./elements.ts";
import { BoardModelError, anchorAt, changedRange, isNoteText, itemRuns, wellFormed, type TextEdit } from "./notes.ts";
import { CELL_BREAK, MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, MAX_TABLE_TEXT, cellText, cellsOf, columnShares, joinShares } from "./table-text.ts";

/** Changes inside a table. Each one touches the characters it must, so two people work in two cells at once (ADR-0136). */

function tableOf(doc: Y.Doc, id: string): { map: Y.Map<unknown>; text: Y.Text } {
  const map: unknown = elementsRoot(doc).get(id);
  const text: unknown = map instanceof Y.Map ? map.get("cells") : undefined;
  if (!(map instanceof Y.Map) || !isNoteText(text)) throw new BoardModelError(`table not found: ${id}`);
  return { map: map as Y.Map<unknown>, text };
}

interface Span {
  start: number;
  end: number;
}

/** Where each cell of each line stands in the text. */
function spansOf(text: string): Span[][] {
  let at = 0;
  return text.split("\n").map((line) => {
    const cells = line.split("\t").map((cell) => {
      const span = { start: at, end: at + cell.length };
      at = span.end + 1;
      return span;
    });
    return cells;
  });
}

/** Gives each row the same number of cells, and returns the places of all cells. */
function squared(text: Y.Text): Span[][] {
  const spans = spansOf(text.toJSON());
  const count = Math.max(...spans.map((row) => row.length));
  // From the last row up, so the places above stay right.
  for (const row of [...spans].reverse()) if (row.length < count) text.insert((row.at(-1) as Span).end, "\t".repeat(count - row.length));
  return spansOf(text.toJSON());
}

const roomFor = (text: Y.Text, more: number): boolean => text.length + more <= MAX_TABLE_TEXT;

/** Scales one side, so the other rows or columns keep their size. */
function scaleSide(map: Y.Map<unknown>, side: "w" | "h", by: number): void {
  const size = map.get(side);
  if (typeof size === "number") map.set(side, Math.min(MAX_ELEMENT_SIZE, Math.max(1, size * by)));
}

/** Runs a change on a square table in one step. The change returns false to leave the table as it is. */
function changeTable(doc: Y.Doc, id: string, change: (table: { map: Y.Map<unknown>; text: Y.Text; spans: Span[][]; columns: number }) => boolean): boolean {
  const { map, text } = tableOf(doc, id);
  let done = false;
  doc.transact(() => {
    const spans = squared(text);
    done = change({ map, text, spans, columns: (spans[0] as Span[]).length });
  });
  return done;
}

/** Adds an empty row, so that it becomes row `at`. Returns false for a full table. */
export function insertRow(doc: Y.Doc, id: string, at: number): boolean {
  return changeTable(doc, id, ({ map, text, spans, columns }) => {
    const cells = "\t".repeat(columns - 1);
    if (spans.length >= MAX_TABLE_ROWS || !roomFor(text, columns)) return false;
    // It goes behind the row above, so a cell that someone writes in keeps the sign on its left.
    const above = spans[at - 1]?.at(-1);
    text.insert(above ? above.end : 0, above ? `\n${cells}` : `${cells}\n`);
    scaleSide(map, "h", (spans.length + 1) / spans.length);
    return true;
  });
}

/** Removes a row. Returns false for the last one. */
export function deleteRow(doc: Y.Doc, id: string, at: number): boolean {
  return changeTable(doc, id, ({ map, text, spans }) => {
    const row = spans[at];
    if (!row || spans.length === 1) return false;
    const [start, end] = [(row[0] as Span).start, (row.at(-1) as Span).end];
    text.delete(at === 0 ? 0 : start - 1, end - start + 1);
    scaleSide(map, "h", (spans.length - 1) / spans.length);
    return true;
  });
}

function setShares(map: Y.Map<unknown>, before: readonly number[], after: readonly number[]): void {
  const sum = (shares: readonly number[]) => shares.reduce((all, share) => all + share, 0);
  if (map.get("columns")) map.set("columns", joinShares(after));
  scaleSide(map, "w", sum(after) / sum(before));
}

const sharesOf = (map: Y.Map<unknown>, count: number): number[] => {
  const columns = map.get("columns");
  return columnShares(typeof columns === "string" ? columns : "", count);
};

/** Adds an empty column, so that it becomes column `at`, as wide as its neighbour. Returns false for a full table. */
export function insertColumn(doc: Y.Doc, id: string, at: number): boolean {
  return changeTable(doc, id, ({ map, text, spans, columns }) => {
    if (columns >= MAX_TABLE_COLUMNS || !roomFor(text, spans.length)) return false;
    for (const row of [...spans].reverse()) text.insert(row[at - 1]?.end ?? (row[0] as Span).start, "\t");
    const shares = sharesOf(map, columns);
    setShares(map, shares, [...shares.slice(0, at), shares[at - 1] ?? (shares[0] as number), ...shares.slice(at)]);
    return true;
  });
}

/** Removes a column. Returns false for the last one. */
export function deleteColumn(doc: Y.Doc, id: string, at: number): boolean {
  return changeTable(doc, id, ({ map, text, spans, columns }) => {
    if (at < 0 || at >= columns || columns === 1) return false;
    for (const row of [...spans].reverse()) {
      const { start, end } = row[at] as Span;
      text.delete(at === 0 ? start : start - 1, end - start + 1);
    }
    const shares = sharesOf(map, columns);
    setShares(map, shares, shares.filter((_, i) => i !== at));
    return true;
  });
}

/**
 * Starts an edit of one cell, as `beginTextEdit` does for a whole text (ADR-0026). The words land in the cell that the
 * person opened, also when others add rows above it or write in the same cell.
 */
export function beginCellEdit(doc: Y.Doc, id: string, row: number, column: number): TextEdit {
  const { map, text } = tableOf(doc, id);
  let span: Span | undefined;
  doc.transact(() => (span = squared(text)[row]?.[column]));
  if (!span) throw new BoardModelError("the table has no such cell");
  const { start, end } = span;
  const lastInRow = text.toJSON()[end] !== "\t";
  const runs = itemRuns(text);
  const before = text.toJSON().slice(start, end).replaceAll(CELL_BREAK, "\n");
  /** Where new words of an empty cell may hang on, or nothing once others removed its row or column. */
  const sideLeft = (): "left" | "right" | undefined => {
    const lives = (index: number): boolean | undefined => {
      const { item } = anchorAt(text, runs, index, 0);
      return item ? !Y.getItem(doc.store, item).deleted : undefined;
    };
    const [left, right] = [start > 0 ? lives(start - 1) : undefined, lives(end)];
    if (end > start) {
      const kept = Array.from({ length: end - start }, (_, i) => start + i).some(lives);
      return kept || (left !== false && right !== false) ? "left" : undefined;
    }
    if (left) return "left";
    // The first row or column went, and its sign with it. The last cell of a row can't tell that from the end of its own row.
    if (left === false) return right && !lastInRow ? "right" : undefined;
    return right === false ? undefined : "left";
  };
  let used = false;
  return {
    text: before,
    commit(input) {
      if (used) return false;
      used = true;
      if (elementsRoot(doc).get(id) !== map || map.get("cells") !== text) return false;
      const next = cellText(wellFormed(input));
      const change = changedRange(cellText(before), next);
      if (!change) return true;
      const words = next.slice(change.start, change.newEnd);
      if (!roomFor(text, words.length - (change.oldEnd - change.start))) throw new BoardModelError(`a table holds at most ${MAX_TABLE_TEXT} characters`);
      const side = sideLeft();
      if (!side) return false;
      const placeOf = (index: number, side: 0 | -1) => Y.createAbsolutePositionFromRelativePosition(anchorAt(text, runs, index, side), doc)?.index;
      const to = placeOf(start + change.oldEnd, side === "left" ? -1 : 0);
      // New words go behind the character on their left, which others never move out of the cell.
      let from = change.oldEnd > change.start || start + change.start === 0 ? placeOf(start + change.start, 0) : to;
      // The empty first cell has no such character, so it starts where its line does.
      if (end === 0 && from) from = text.toJSON().lastIndexOf("\n", from - 1) + 1;
      if (from === undefined || to === undefined) return false;
      doc.transact(() => {
        if (change.oldEnd > change.start && to > from) text.delete(from, to - from);
        if (words) text.insert(from, words);
      });
      return true;
    },
  };
}

/** The text of one cell, or undefined for a cell that isn't there. */
export const cellAt = (cells: string, row: number, column: number): string | undefined => cellsOf(cells)[row]?.[column];
