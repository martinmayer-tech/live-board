/** The cells of a table are one live text: a tab between cells, and a new line between rows (ADR-0136). */
export const MAX_TABLE_TEXT = 10_000;
export const MAX_TABLE_ROWS = 100;
export const MAX_TABLE_COLUMNS = 20;
/** A new line inside a cell. It keeps one character, so a place in the cell is a place in the text. */
export const CELL_BREAK = "\u2028";

/** The rows of a table, each as long as the longest. */
export function cellsOf(cells: string): string[][] {
  const rows = cells.split("\n").slice(0, MAX_TABLE_ROWS).map((line) => line.split("\t").slice(0, MAX_TABLE_COLUMNS));
  const count = Math.max(...rows.map((row) => row.length));
  return rows.map((row) => Array.from({ length: count }, (_, i) => (row[i] ?? "").replaceAll(CELL_BREAK, "\n")));
}

/** Text that stays inside one cell. */
export const cellText = (value: string): string => value.replaceAll("\t", " ").replace(/\r\n|\r|\n/g, CELL_BREAK);

export const joinCells = (rows: readonly (readonly string[])[]): string => rows.map((row) => row.map(cellText).join("\t")).join("\n");

export function isCells(value: unknown): boolean {
  if (typeof value !== "string" || value.length > MAX_TABLE_TEXT || value.includes("\r")) return false;
  const lines = value.split("\n");
  return lines.length <= MAX_TABLE_ROWS && lines.every((line) => line.split("\t").length <= MAX_TABLE_COLUMNS);
}

const SHARES = /^(?:[1-9]\d{0,3}(?:,[1-9]\d{0,3}){0,19})?$/;
export const isShares = (value: unknown): boolean => typeof value === "string" && SHARES.test(value);

/** How wide each column is next to the others. A column without a share gets the average. */
export function columnShares(columns: string, count: number): number[] {
  const known = columns ? columns.split(",").slice(0, count).map(Number) : [];
  const average = known.length ? known.reduce((sum, share) => sum + share, 0) / known.length : 1;
  return Array.from({ length: count }, (_, i) => known[i] ?? average);
}

/** Widths as the shares that a table stores. */
export function joinShares(widths: readonly number[]): string {
  const all = widths.reduce((sum, width) => sum + width, 0);
  return widths.map((width) => Math.max(1, Math.round((width / all) * 1000))).join(",");
}
