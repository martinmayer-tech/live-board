import type { DepthMove, Side } from "board-model";
import { selectionKey } from "./board-input.ts";
import type { Tool } from "./board-state.ts";

/** What a key press on the board asks for (ADR-0113). */
export type KeyCommand =
  | { do: "undo" | "redo" | "selectAll" | "duplicate" | "group" | "ungroup" | "delete" | "clear" | "edit" | "zoomIn" | "zoomOut" | "zoomReset" | "zoomFit" | "zoomSelection" | "find" | "commands" | "talk" | "map" }
  | { do: "tool"; tool: Tool }
  | { do: "order"; move: DepthMove }
  | { do: "nudge"; dx: number; dy: number }
  | { do: "size"; dw: number; dh: number }
  | { do: "help" }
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
  k: { name: "card" },
  b: { name: "table" },
  x: { name: "code" },
  w: { name: "doc" },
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
const SIZE_STEP = 10;
const GROW: Readonly<Record<string, Side>> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "top", ArrowDown: "bottom" };

function withControl(key: string, shift: boolean): KeyCommand | null {
  const side = GROW[key];
  if (side) return { do: "grow", side };
  if (key === "z") return { do: shift ? "redo" : "undo" };
  if (key === "y") return { do: "redo" };
  if (key === "a") return { do: "selectAll" };
  if (key === "f") return { do: "find" };
  if (key === "k") return { do: "commands" };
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
  if (key === "?") return { do: "help" };
  if (key === "3") return { do: "map" };
  if (key === "/") return { do: "talk" };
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
  if (press.altKey) {
    const arrow = selected ? ARROWS[key] : undefined;
    return arrow ? { do: "size", dw: arrow[0] * SIZE_STEP, dh: arrow[1] * SIZE_STEP } : null;
  }
  const action = selectionKey(key, selected);
  if (action) return { do: action };
  if (key === "Escape") return { do: "tool", tool: { name: "select" } };
  if (key === "Enter") return { do: selected ? "edit" : "cycle", ...(selected ? {} : { by: 1 }) } as KeyCommand;
  return (selected ? onSelection(key, press) : null) ?? alone(key);
}

/** The help page of the keys. A Mac uses Command in place of Ctrl. */
export const keyHelp = (): readonly { title: string; keys: readonly (readonly [keys: string, does: string])[] }[] => [
  {
    title: "Tools",
    keys: [["V", "Select"], ["H", "Move around"], ["N", "Sticky note"], ["T", "Text"], ["R", "Rectangle"], ["O", "Ellipse"], ["D", "Diamond"], ["L", "Connector"], ["F", "Frame"], ["K", "Task"], ["B", "Table"], ["X", "Code"], ["W", "Document"], ["C", "Comment"], ["P", "Pen"], ["M", "Highlighter"], ["E", "Eraser"], ["S", "Stamp"], ["Enter", "Place the object of the tool in the middle"]],
  },
  {
    title: "Find and select",
    keys: [["Ctrl + K", "Find an action, an object, or a board"], ["Ctrl + F", "Find words"], ["Enter", "Select the nearest object"], ["Tab", "Next object"], ["Shift + Tab", "Previous object"], ["Ctrl + A", "Select everything"], ["Escape", "Select nothing"]],
  },
  {
    title: "Change",
    keys: [["Enter", "Write in the object"], ["Tab or Enter in a table", "Write in the next cell, or the one below"], ["Escape in a code block", "End the code"], ["Tab while writing", "Add a branch, and write in it"], ["Alt + Enter while writing", "Add one more branch beside it"], ["Arrows", "Move"], ["Shift + arrows", "Move ten times as far"], ["Alt + arrows", "Change the size"], ["Ctrl + arrows", "Add a connected copy"], ["Ctrl + D", "Duplicate"], ["Ctrl + G", "Group"], ["Ctrl + Shift + G", "Ungroup"], ["] or [", "To the front or the back"], ["Delete", "Delete"], ["Ctrl + Z", "Undo"], ["Ctrl + Shift + Z", "Redo"]],
  },
  { title: "View", keys: [["+ or -", "Zoom in or out"], ["0", "Back to 100%"], ["1", "Show the whole board"], ["2", "Show the selection"], ["3", "Show or hide the small map"], ["?", "Show these keys"]] },
  { title: "Talk", keys: [["/", "Say a few words, or react"]] },
];
