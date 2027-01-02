import { MAX_MARKED_LINE } from "board-model";

/** A part of one line of Markdown, and how the editor shows it. */
export interface Look {
  from: number;
  to: number;
  kind: "bold" | "italic" | "strike" | "code" | "link" | "sign" | "dot" | "task";
}

const INLINE: readonly (readonly [Look["kind"], RegExp, number])[] = [
  ["bold", /\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)/gu, 2],
  ["bold", /(?<![\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/gu, 2],
  ["italic", /(?<![\p{L}\p{N}*])\*(?=[^\s*])([^*]+?)(?<=\S)\*(?![\p{L}\p{N}*])/gu, 1],
  ["italic", /(?<![\p{L}\p{N}_])_(?=[^\s_])([^_]+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, 1],
  ["strike", /~~(?=\S)(.+?)(?<=\S)~~/gu, 2],
];
const LINK = /\[([^[\]\n]{1,200})\]\((https?:\/\/[^\s()<>"]+)\)/giu;
const BARE = /https?:\/\/[^\s<>"()]+/giu;

/** The class of a whole line. */
export function lineClass(line: string): string | undefined {
  const heading = /^(#{1,6})\s/.exec(line)?.[1]?.length;
  if (heading) return `doc-h${Math.min(3, heading)}`;
  if (/^\s*>/.test(line)) return "doc-quote";
  return undefined;
}

/** The looks of one line, in the order of their starts. `sign` is a mark that hides while the caret is on another line. */
export function looksOf(line: string): Look[] {
  const looks: Look[] = [];
  if (line.length > MAX_MARKED_LINE) return looks;
  const add = (kind: Look["kind"], from: number, to: number) => {
    if (to > from) looks.push({ kind, from, to });
  };
  const heading = /^#{1,6}\s+/.exec(line)?.[0].length ?? 0;
  const quote = /^\s*>\s?/.exec(line)?.[0].length ?? 0;
  add("sign", 0, heading || quote);
  const list = /^(\s*)([-*•])(\s+)(\[[ xX]\](?=\s|$))?/.exec(line);
  if (list) {
    const [, space = "", dot = "", gap = "", box = ""] = list;
    const at = space.length;
    const end = at + dot.length + gap.length;
    if (box) add("task", at, end + box.length);
    else add("dot", at, at + 1);
  }
  // Code and addresses keep their signs, so what follows leaves them alone.
  const codes: [number, number][] = [];
  for (const match of line.matchAll(/`([^`\n]+)`/g)) {
    const end = match.index + match[0].length;
    codes.push([match.index, end]);
    add("sign", match.index, match.index + 1);
    add("code", match.index, end);
    add("sign", end - 1, end);
  }
  const free = (from: number, to: number) => codes.every(([a, b]) => to <= a || from >= b || (from < a && to > b));
  const names: [number, number][] = [];
  for (const match of line.matchAll(LINK)) {
    const end = match.index + match[0].length;
    const name = match.index + 1 + (match[1] as string).length;
    if (!free(match.index, end)) continue;
    names.push([match.index, end]);
    add("sign", match.index, match.index + 1);
    add("link", match.index + 1, name);
    add("sign", name, end);
  }
  for (const match of line.matchAll(BARE)) {
    const end = match.index + match[0].length;
    if (free(match.index, end) && names.every(([a, b]) => end <= a || match.index >= b)) {
      add("link", match.index, end);
      codes.push([match.index, end]);
    }
  }
  for (const [kind, pattern, size] of INLINE) {
    for (const match of line.matchAll(pattern)) {
      const end = match.index + match[0].length;
      // A mark inside an address belongs to it.
      if (!free(match.index, end) || names.some(([a, b]) => match.index > a && end < b && match.index > line.indexOf("](", a))) continue;
      add("sign", match.index, match.index + size);
      add(kind, match.index, end);
      add("sign", end - size, end);
    }
  }
  return looks.sort((a, b) => a.from - b.from || b.to - a.to);
}

/** The address under a place of a line. */
export const addressAt = (line: string, at: number): string | undefined =>
  [...[...line.matchAll(LINK)].map((match) => [match.index, match[0].length, match[2]] as const), ...[...line.matchAll(BARE)].map((match) => [match.index, match[0].length, match[0]] as const)]
    .find(([from, length]) => at >= from && at <= from + length)?.[2];
