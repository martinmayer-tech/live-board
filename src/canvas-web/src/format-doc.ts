import { continueList, makeLink, toggleList, toggleMark, type Selected } from "./format-text.ts";

// What the buttons and keys of the wide view do to Markdown (ADR-0149).

const TASK = /^(\s*[-*•]\s+)\[[ xX]\](?:\s+|$)/;
const HEADING = /^#{1,6}\s+/;
const QUOTE = /^\s*>\s?/;

/** Runs over the selected lines as one piece. */
function onLines({ value, start, end }: Selected, change: (lines: string[]) => string[]): Selected {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const stop = value.indexOf("\n", Math.max(from, end));
  const to = stop < 0 ? value.length : stop;
  const old = value.slice(from, to);
  const next = change(old.split("\n")).join("\n");
  const moved = next.length - old.length;
  return { value: value.slice(0, from) + next + value.slice(to), start: start === end ? Math.max(from, end + moved) : from, end: Math.max(from, end + moved) };
}

/** Puts a sign on both sides of the selected words, or takes it away. */
export function toggleSign({ value, start, end }: Selected, sign: "~~" | "`"): Selected {
  const size = sign.length;
  if (value.slice(start - size, start) === sign && value.slice(end, end + size) === sign) {
    return { value: value.slice(0, start - size) + value.slice(start, end) + value.slice(end + size), start: start - size, end: end - size };
  }
  return { value: value.slice(0, start) + sign + value.slice(start, end) + sign + value.slice(end), start: start + size, end: end + size };
}

/** Level 0 makes plain text. */
export const setHeading = (at: Selected, level: number): Selected =>
  onLines(at, (lines) => lines.map((line) => (line.trim() || lines.length === 1 ? `${"#".repeat(level)}${level ? " " : ""}${line.replace(HEADING, "")}` : line)));

export const toggleQuote = (at: Selected): Selected =>
  onLines(at, (lines) => (lines.every((line) => QUOTE.test(line)) ? lines.map((line) => line.replace(QUOTE, "")) : lines.map((line) => `> ${line}`)));

export function toggleTasks(at: Selected): Selected {
  return onLines(at, (lines) => (lines.every((line) => TASK.test(line))
    ? lines.map((line) => line.replace(TASK, "$1"))
    : lines.map((line) => (TASK.test(line) ? line : line.replace(/^(\s*)(?:(?:[-*•]|\d{1,3}[.)])\s+)?/, "$1- [ ] ")))));
}

/** Moves the lines of a list in or out. Gives undefined outside a list, so Tab keeps its own meaning there. */
export function indentList(at: Selected, by: 1 | -1): Selected | undefined {
  const from = at.value.lastIndexOf("\n", at.start - 1) + 1;
  if (!/^\s*(?:[-*•]|\d{1,3}[.)])\s/.test(at.value.slice(from))) return undefined;
  return onLines(at, (lines) => lines.map((line) => (by > 0 ? `  ${line}` : line.replace(/^(?: {1,2}|\t)/, ""))));
}

/** A new line in a list or a quote goes on with its mark, and an empty one ends it. */
export function continueDoc(at: Selected): Selected | undefined {
  const from = at.value.lastIndexOf("\n", at.start - 1) + 1;
  const before = at.value.slice(from, at.start);
  const [whole, lead] = TASK.exec(before) ?? /^((\s*>\s?))/.exec(before) ?? [];
  if (whole === undefined || lead === undefined) return continueList(at);
  if (!before.slice(whole.length).trim()) return { value: at.value.slice(0, from) + at.value.slice(at.end), start: from, end: from };
  const next = `\n${TASK.test(before) ? `${lead}[ ] ` : lead}`;
  const place = at.start + next.length;
  return { value: at.value.slice(0, at.start) + next + at.value.slice(at.end), start: place, end: place };
}

/** Puts lines of their own below the line of the caret. */
function addBelow({ value, end }: Selected, lines: string, caret: number): Selected {
  const stop = value.indexOf("\n", end);
  const at = stop < 0 ? value.length : stop;
  const line = value.slice(value.lastIndexOf("\n", at - 1) + 1, at);
  const before = at === 0 ? "" : line.trim() ? "\n\n" : "\n";
  const place = at + before.length + caret;
  return { value: `${value.slice(0, at)}${before}${lines}\n${value.slice(at)}`, start: place, end: place };
}

export type DocCommand = "bold" | "italic" | "strike" | "code" | "link" | "dots" | "numbers" | "tasks" | "quote" | "table" | "rule" | `heading${0 | 1 | 2 | 3}`;

export function formatDoc(at: Selected, command: DocCommand): Selected | undefined {
  switch (command) {
    case "bold": return toggleMark(at, "**");
    case "italic": return toggleMark(at, "*");
    case "strike": return toggleSign(at, "~~");
    case "code": return toggleSign(at, "`");
    case "link": return makeLink(at);
    case "dots": return toggleList(at, "dots");
    case "numbers": return toggleList(at, "numbers");
    case "tasks": return toggleTasks(at);
    case "quote": return toggleQuote(at);
    case "table": return addBelow(at, "| Column | Column |\n| --- | --- |\n|  |  |", 2);
    case "rule": return addBelow(at, "---", 4);
    default: return setHeading(at, Number(command.at(-1)));
  }
}
