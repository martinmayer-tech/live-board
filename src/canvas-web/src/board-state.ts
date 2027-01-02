import type { BoardItem, Layer, ShapeName, Stamp } from "board-model";
import type { EditorBox } from "./board-input.ts";
import type { PlanView } from "./plan-view.ts";
import type { Cell } from "./table-layout.ts";

export type InkTool = "pen" | "highlighter";
export interface InkLook {
  stroke: string;
  strokeWidth: number;
}

/** What a press on the board does next. */
export type Tool = { name: "select" } | { name: "hand" } | { name: "note" } | { name: "text" } | { name: "connector" } | { name: "frame" } | { name: "shape"; shape: ShapeName } | { name: "pen" } | { name: "highlighter" } | { name: "eraser" } | { name: "stamp"; stamp: Stamp } | { name: "part"; part: string } | { name: "comment" } | { name: "table" } | { name: "card" } | { name: "code" } | { name: "doc" } | { name: "icon"; icon: { name: string; path: string } };
export type ToolName = Tool["name"];

/** What the bars around the board show. The editor replaces it whole, so React can compare it. */
export interface BoardState {
  tool: Tool;
  /** True for a viewer, whose bars offer no change. */
  readOnly: boolean;
  selected: readonly BoardItem[];
  /** The screen box around the selection, while it rests. */
  selectionBox: Pick<EditorBox, "left" | "top" | "width" | "height"> | null;
  /** The cell of the selected table that the buttons act on, and its place on the screen (ADR-0136). */
  cell: Cell | null;
  cellBox: Pick<EditorBox, "left" | "top" | "width" | "height"> | null;
  zoom: number;
  /** The colour of the next note. */
  noteColour: string;
  /** The next stroke of each drawing tool. */
  ink: Readonly<Record<InkTool, InkLook>>;
  canUndo: boolean;
  canRedo: boolean;
  /** True while the list of keys shows. */
  help: boolean;
  /** The bar that is open at the top or the bottom. */
  panel: "find" | "talk" | "present" | "layers" | "share" | "commands" | null;
  /** The window over the board that is open. */
  dialog: "gallery" | "diagram" | "list" | "play" | "web" | "voice" | "crop" | null;
  /** The rows of a file that wait for a person to say what they become (ADR-0152). */
  rows: { name: string; rows: readonly (readonly string[])[] } | null;
  /** A PDF file that waits for a person to choose its pages (ADR-0153). */
  pdf: File | null;
  /** The video, the sound, or the web page that plays beside the board. */
  playing: string | null;
  /** True while the small map shows. */
  map: boolean;
  /** The document that the wide view shows (ADR-0149). */
  doc: string | null;
  /** The view of the plan that is open (ADR-0150). */
  plan: PlanView | null;
  /** The layers of the board (ADR-0151). */
  layers: readonly Layer[];
}

export const START_STATE: BoardState = {
  tool: { name: "select" },
  readOnly: false,
  selected: [],
  selectionBox: null,
  cell: null,
  cellBox: null,
  zoom: 1,
  noteColour: "#ffe58a",
  ink: { pen: { stroke: "#1f2328", strokeWidth: 4 }, highlighter: { stroke: "#ffd60a", strokeWidth: 20 } },
  canUndo: false,
  canRedo: false,
  help: false,
  panel: null,
  dialog: null,
  rows: null,
  pdf: null,
  playing: null,
  map: false,
  doc: null,
  plan: null,
  layers: [],
};

/** Holds one value, and tells listeners when a field of it changes. */
export class Store<T extends object> {
  private readonly listeners = new Set<() => void>();
  constructor(private value: T) {}

  readonly get = (): T => this.value;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  set(change: Partial<T>): void {
    const same = (Object.keys(change) as (keyof T)[]).every((key) => Object.is(this.value[key], change[key]));
    if (same) return;
    this.value = { ...this.value, ...change };
    for (const listener of this.listeners) listener();
  }
}
