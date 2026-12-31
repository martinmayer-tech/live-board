import { NO_PAINT, type BoardItem, type ItemPatch } from "board-model";

/** Swatches with names, so a colour is never the only cue. The first row suits notes. */
export const NOTE_COLOURS: readonly [string, string][] = [
  ["#ffe58a", "Yellow"], ["#ffc9a3", "Orange"], ["#ffb8c6", "Pink"], ["#d9c2ff", "Purple"],
  ["#b5d6ff", "Blue"], ["#a8ebe0", "Teal"], ["#bfeaa5", "Green"], ["#e6e6e1", "Grey"],
];
export const PAINTS: readonly [string, string][] = [
  ["#ffffff", "White"], ...NOTE_COLOURS, ["#1f2328", "Black"], ["#d62828", "Strong red"], ["#c2410c", "Strong orange"],
  ["#1f7a4d", "Strong green"], ["#2f5bd3", "Strong blue"], ["#7209b7", "Strong purple"],
];
/** Bright colours that stay readable when half clear. */
export const HIGHLIGHTS: readonly [string, string][] = [["#ffd60a", "Yellow"], ["#ff9f1c", "Orange"], ["#ff5d8f", "Pink"], ["#b388ff", "Purple"], ["#4cc9f0", "Blue"], ["#70e000", "Green"]];
export const FONT_SIZES: readonly [number, string][] = [[12, "Small"], [16, "Medium"], [24, "Large"], [40, "Extra large"], [64, "Huge"]];

/** The value that every item shares in a field, or undefined when they differ or one lacks it. */
export function sharedValue(items: readonly BoardItem[], field: string): unknown {
  const values = new Set(items.map((item) => (item as unknown as ItemPatch)[field]));
  return values.size === 1 ? [...values][0] : undefined;
}

/** True when every item has the field, so one control can change them all. */
export function allHave(items: readonly BoardItem[], field: string): boolean {
  return items.length > 0 && items.every((item) => field in item);
}

/** The colour patch for a fill, with letters that stay readable on it. */
export function fillPatch(fill: string): ItemPatch {
  return fill === NO_PAINT ? { fill } : { fill, textColour: isDark(fill) ? "#ffffff" : "#1f2328" };
}

export function isDark(colour: string): boolean {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16)) as [number, number, number];
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}
