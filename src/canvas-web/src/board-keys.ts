import type { DepthMove, Side } from "board-model";
import { selectionKey } from "./board-input.ts";
import type { Tool } from "./board-state.ts";

/** What a key press on the board asks for (ADR-0113). */
export type KeyCommand =
  | { do: "undo" | "redo" | "selectAll" | "duplicate" | "group" | "ungroup" | "delete" | "clear" | "edit" | "zoomIn" | "zoomOut" | "zoomReset" | "zoomFit" | "zoomSelection" }
  | { do: "tool"; tool: Tool }
  | { do: "order"; move: DepthMove }
  | { do: "nudge"; dx: number; dy: number }
  | { do: "cycle"; by: 1 | -1 }
  | { do: "grow"; side: Side };

export interface KeyPress {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

/** The tool of each letter. The tool rail shows the same letters. */
export const TOOL_KEYS: Readonly<Record<string, Tool>> = {
  v: { name: "select" },
  h: { name: "hand" },
  n: { name: "note" },
  t: { name: "text" },
  l: { name: "connector" },
  c: { name: "comment" },
  f: { name: "frame" },
  p: { name: "pen" },
  m: { name: "highlighter" },
  e: { name: "eraser" },
  s: { name: "stamp", stamp: "👍" },
  r: { name: "shape", shape: "rect" },
  o: { name: "shape", shape: "ellipse" },
  d: { name: "shape", shape: "diamond" },
};

const ARROWS: Readonly<Record<string, [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const FAST_NUDGE = 10;
const GROW: Readonly<Record<string, Side>> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "top", ArrowDown: "bottom" };

function withControl(key: string, shift: boolean): KeyCommand | null {
  const side = GROW[key];
  if (side) return { do: "grow", side };
  if (key === "z") return { do: shift ? "redo" : "undo" };
  if (key === "y") return { do: "redo" };
  if (key === "a") return { do: "selectAll" };
  if (key === "d") return { do: "duplicate" };
  if (key === "g") return { do: shift ? "ungroup" : "group" };
  if (key === "]") return { do: "order", move: "forward" };
  if (key === "[") return { do: "order", move: "backward" };
  return null;
}

function alone(key: string): KeyCommand | null {
  if (key === "+" || key === "=") return { do: "zoomIn" };
  if (key === "-") return { do: "zoomOut" };
  if (key === "0") return { do: "zoomReset" };
  if (key === "1") return { do: "zoomFit" };
  const tool = TOOL_KEYS[key];
  return tool ? { do: "tool", tool } : null;
}

function onSelection(key: string, press: KeyPress): KeyCommand | null {
  const arrow = ARROWS[key];
  const step = press.shiftKey ? FAST_NUDGE : 1;
  if (arrow) return { do: "nudge", dx: arrow[0] * step, dy: arrow[1] * step };
  if (key === "Tab") return { do: "cycle", by: press.shiftKey ? -1 : 1 };
  if (key === "2") return { do: "zoomSelection" };
  if (key === "]") return { do: "order", move: "front" };
  if (key === "[") return { do: "order", move: "back" };
  return null;
}

/**
 * Tab and the arrows act only while something is selected, so the keyboard can always leave the board.
 * Enter with nothing selected picks the item nearest the middle of the view.
 */
export function keyCommand(press: KeyPress, selected: number): KeyCommand | null {
  const key = press.key.length === 1 ? press.key.toLowerCase() : press.key;
  if (press.ctrlKey || press.metaKey) return withControl(key, press.shiftKey === true);
  if (press.altKey) return null;
  const action = selectionKey(key, selected);
  if (action) return { do: action };
  if (key === "Escape") return { do: "tool", tool: { name: "select" } };
  if (key === "Enter") return { do: selected ? "edit" : "cycle", ...(selected ? {} : { by: 1 }) } as KeyCommand;
  return (selected ? onSelection(key, press) : null) ?? alone(key);
}
