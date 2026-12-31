import { cellsOf, columnShares, type ElementOf } from "board-model";
import type { Point } from "./camera.ts";
import type { Box } from "./geometry.ts";
import { LINE_HEIGHT, wrapText, type Measure } from "./item-text.ts";
import { layoutText } from "./rich-layout.ts";

// Where the cells of a table are (ADR-0136). The board, the SVG file, the text editor, and a press all read it.

export type TableItem = ElementOf<"table">;
export interface Cell {
  row: number;
  column: number;
}
export const CELL_PADDING = { x: 8, y: 7 };

/** The tint behind the head row. */
export const HEAD_ALPHA = 0.07;

export interface TableLayout {
  rows: string[][];
  /** The left edge of each column and the right edge of the last, from the corner of the table. */
  xs: number[];
  /** The top edge of each row and the bottom edge of the last. */
  ys: number[];
  /** The least height that shows every word. */
  least: number;
}

const known = new WeakMap<TableItem, { measure: Measure; layout: TableLayout }>();

const starts = (sizes: readonly number[]): number[] => sizes.reduce((edges, size) => [...edges, (edges.at(-1) as number) + size], [0]);

/** True for a cell in the head of its table. */
export const inHead = (item: TableItem, row: number): boolean => item.header && row === 0;

export const cellFrame = (item: TableItem, row: number, width: number) =>
  ({ width: Math.max(1, width - 2 * CELL_PADDING.x), fontSize: item.fontSize, bold: inHead(item, row), align: "left" }) as const;

function build(item: TableItem, measure: Measure): TableLayout {
  const rows = cellsOf(item.cells);
  const shares = columnShares(item.columns, (rows[0] as string[]).length);
  const all = shares.reduce((sum, share) => sum + share, 0);
  const widths = shares.map((share) => (share / all) * item.w);
  const linesOf = (text: string, row: number, column: number): number => {
    if (!text) return 1;
    const frame = cellFrame(item, row, widths[column] as number);
    return layoutText(text, frame, measure)?.lines.length ?? wrapText(text, frame.width, (words) => measure(words, item.fontSize, frame.bold)).length;
  };
  const heights = rows.map((row, r) => Math.max(...row.map((text, c) => linesOf(text, r, c))) * item.fontSize * LINE_HEIGHT + 2 * CELL_PADDING.y);
  const least = heights.reduce((sum, height) => sum + height, 0);
  // The rows share the height that they don't need.
  const spare = Math.max(0, item.h - least) / rows.length;
  return { rows, least, xs: starts(widths), ys: starts(heights.map((height) => height + spare)) };
}

export function tableLayout(item: TableItem, measure: Measure): TableLayout {
  const found = known.get(item);
  if (found?.measure === measure) return found.layout;
  const layout = build(item, measure);
  known.set(item, { measure, layout });
  return layout;
}

/** The box of a cell on the board. A cell that is gone gives its nearest neighbour. */
export function cellBox(item: TableItem, { row, column }: Cell, measure: Measure): Box {
  const { xs, ys } = tableLayout(item, measure);
  const [r, c] = [Math.min(row, ys.length - 2), Math.min(column, xs.length - 2)];
  const [x, y] = [xs[c] as number, ys[r] as number];
  return { x: item.x + x, y: item.y + y, w: (xs[c + 1] as number) - x, h: (ys[r + 1] as number) - y };
}

const slot = (edges: readonly number[], at: number): number => Math.max(0, Math.min(edges.length - 2, edges.filter((edge) => edge <= at).length - 1));

/** The cell under a point of the board. */
export function cellUnder(item: TableItem, at: Point, measure: Measure): Cell {
  const { xs, ys } = tableLayout(item, measure);
  return { row: slot(ys, at.y - item.y), column: slot(xs, at.x - item.x) };
}

/** The column whose right edge is near a point, or undefined. The outer edge belongs to the outline. */
export function edgeNear(item: TableItem, at: Point, reach: number, measure: Measure): number | undefined {
  const { xs, ys } = tableLayout(item, measure);
  if (at.y < item.y || at.y > item.y + (ys.at(-1) as number)) return undefined;
  const found = xs.slice(1, -1).findIndex((x) => Math.abs(item.x + x - at.x) <= reach);
  return found < 0 ? undefined : found;
}
