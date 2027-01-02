import type { ElementOf, Language } from "board-model";
import { codeRuns, type CodePart } from "./code-words.ts";

export type CodeItem = ElementOf<"code">;

// How a code block sits on the board. The canvas, the editor, and the drawing in a file all read this (ADR-0144).
export const CODE_FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", "Courier New", monospace';
export const CODE_PADDING = 12;
export const CODE_LINE = 1.5;
const TAB = "  ";

export const CODE_LOOK = {
  light: { ground: "#f6f7f9", edge: "#d0d4da", plain: "#1f2328", comment: "#59636e", string: "#0a5c36", number: "#953800", keyword: "#6f2da8" },
  dark: { ground: "#1f2430", edge: "#1f2430", plain: "#e6e9ef", comment: "#a3adba", string: "#a5d6a7", number: "#ffb77c", keyword: "#d2b0ff" },
} as const;
export const codeLook = ({ dark }: Pick<CodeItem, "dark">) => CODE_LOOK[dark ? "dark" : "light"];

export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = {
  text: "Plain text", javascript: "JavaScript", typescript: "TypeScript", python: "Python", java: "Java", csharp: "C#", cpp: "C and C++", go: "Go", rust: "Rust",
  php: "PHP", ruby: "Ruby", sql: "SQL", html: "HTML", css: "CSS", json: "JSON", yaml: "YAML", shell: "Shell",
};

let letter: number | undefined;
/** The width of a letter as a part of its height. Every letter of this font has the same one. */
export function letterWidth(): number {
  if (letter !== undefined) return letter;
  const context = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!context) return 0.6;
  context.font = `100px ${CODE_FONT}`;
  return (letter = context.measureText("0").width / 100 || 0.6);
}

export interface PlacedRun {
  part: CodePart;
  /** How many letters come before it in its line. */
  column: number;
  text: string;
}
export interface CodeLayout {
  lines: PlacedRun[][];
  /** The width of one letter, and the height of one line. */
  letter: number;
  step: number;
  /** The height that the lines need with their edges. */
  height: number;
}

const kept = new WeakMap<object, CodeLayout>();

/** The lines of a code block, which break at its edge. */
export function codeLayout(item: CodeItem): CodeLayout {
  const known = kept.get(item);
  if (known) return known;
  const letter = letterWidth() * item.fontSize;
  const columns = Math.max(1, Math.floor((item.w - 2 * CODE_PADDING) / letter + 1e-6));
  const lines: PlacedRun[][] = [[]];
  let column = 0;
  const next = () => {
    lines.push([]);
    column = 0;
  };
  for (const { part, text } of codeRuns(item.text.replace(/\r\n?/g, "\n").replaceAll("\t", TAB), item.language)) {
    text.split("\n").forEach((piece, i) => {
      if (i > 0) next();
      const letters = [...piece];
      while (letters.length) {
        if (column >= columns) next();
        const taken = letters.splice(0, columns - column).join("");
        (lines.at(-1) as PlacedRun[]).push({ part, column, text: taken });
        column += [...taken].length;
      }
    });
  }
  const step = item.fontSize * CODE_LINE;
  const layout = { lines, letter, step, height: lines.length * step + 2 * CODE_PADDING };
  kept.set(item, layout);
  return layout;
}
