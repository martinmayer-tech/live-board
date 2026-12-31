import type { BoardItem, ShapeName } from "board-model";
import type { EditorBox } from "./board-input.ts";

/** What a press on the board does next. */
export type Tool = { name: "select" } | { name: "hand" } | { name: "note" } | { name: "text" } | { name: "connector" } | { name: "frame" } | { name: "shape"; shape: ShapeName };
export type ToolName = Tool["name"];

/** What the bars around the board show. The editor replaces it whole, so React can compare it. */
export interface BoardState {
  tool: Tool;
  selected: readonly BoardItem[];
  /** The screen box around the selection, while it rests. */
  selectionBox: Pick<EditorBox, "left" | "top" | "width" | "height"> | null;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
}

export const START_STATE: BoardState = {
  tool: { name: "select" },
  selected: [],
  selectionBox: null,
  zoom: 1,
  canUndo: false,
  canRedo: false,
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
