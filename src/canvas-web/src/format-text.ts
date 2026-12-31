/** The value of a text field with its selection. */
export interface Selected {
  value: string;
  start: number;
  end: number;
}

const MARK = /^(\s*)((?:[-*•])|(?:\d{1,3}[.)]))\s+/;
const ADDRESS = /^https?:\/\/[^\s<>"()]+$/i;

/** Puts a mark on both sides of the selection, or takes it away. With nothing selected, it takes the word at the caret. */
export function toggleMark({ value, start, end }: Selected, mark: "**" | "*"): Selected {
  if (start === end) {
    start -= /[\p{L}\p{N}]*$/u.exec(value.slice(0, start))?.[0].length ?? 0;
    end += /^[\p{L}\p{N}]*/u.exec(value.slice(end))?.[0].length ?? 0;
  }
  // A mark touches the words that it holds.
  const chosen = value.slice(start, end);
  start += chosen.length - chosen.trimStart().length;
  end = Math.max(start, end - (chosen.length - chosen.trimEnd().length));
  const size = mark.length;
  const before = /\**$/.exec(value.slice(0, start))?.[0].length ?? 0;
  const after = /^\**/.exec(value.slice(end))?.[0].length ?? 0;
  const stars = Math.min(before, after);
  // Three stars hold both marks, so one star is italic, and two are bold.
  const marked = size === 2 ? stars >= 2 : stars % 2 === 1;
  if (marked) return { value: value.slice(0, start - size) + value.slice(start, end) + value.slice(end + size), start: start - size, end: end - size };
  // Each line gets its own mark, because a mark never spans two lines.
  const inner = value.slice(start, end).split("\n").map((line) => {
    const lead = MARK.exec(line)?.[0] ?? "";
    const words = line.slice(lead.length);
    return words.trim() || start === end ? `${lead}${mark}${words}${mark}` : line;
  }).join("\n");
  const single = !inner.includes("\n") && !MARK.test(value.slice(start, end));
  return { value: value.slice(0, start) + inner + value.slice(end), start: start + (single ? size : 0), end: start + inner.length - (single ? size : 0) };
}

/** Turns the selected lines into a list, or back into plain lines. */
export function toggleList({ value, start, end }: Selected, kind: "dots" | "numbers"): Selected {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const stop = value.indexOf("\n", Math.max(from, end));
  const to = stop < 0 ? value.length : stop;
  const lines = value.slice(from, to).split("\n");
  const has = (line: string): boolean => {
    const mark = MARK.exec(line)?.[2];
    return mark !== undefined && /\d/.test(mark) === (kind === "numbers");
  };
  const off = lines.every(has);
  const next = lines.map((line, index) => {
    const space = /^\s*/.exec(line)?.[0] ?? "";
    const words = line.replace(MARK, "").trimStart();
    return off ? space + words : `${space}${kind === "dots" ? "-" : `${index + 1}.`} ${words}`;
  }).join("\n");
  const moved = next.length - (to - from);
  return { value: value.slice(0, from) + next + value.slice(to), start: start === end ? Math.max(from, end + moved) : from, end: Math.max(from, end + moved) };
}

/** A new line in a list starts with the next mark. On an empty line of a list, the list ends. Gives undefined outside a list. */
export function continueList({ value, start, end }: Selected): Selected | undefined {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const found = MARK.exec(value.slice(from, start));
  if (!found) return undefined;
  const [lead, space = "", mark = ""] = found;
  if (value.slice(from + lead.length, start).trim() === "") return { value: value.slice(0, from) + value.slice(end), start: from, end: from };
  const next = `\n${space}${/\d/.test(mark) ? `${Number.parseInt(mark, 10) + 1}${mark.at(-1)}` : mark} `;
  const at = start + next.length;
  return { value: value.slice(0, start) + next + value.slice(end), start: at, end: at };
}

/** Names a web address with the selected words. Without an address, it selects the place where one goes. */
export function makeLink({ value, start, end }: Selected, address = ""): Selected | undefined {
  const words = value.slice(start, end);
  if (address && (!ADDRESS.test(address) || !words.trim())) return undefined;
  if (/[[\]\n]/.test(words)) return undefined;
  const name = words.trim() || "link";
  const href = address || "https://";
  const next = `[${name}](${href})`;
  const at = start + next.length - 1;
  return { value: value.slice(0, start) + next + value.slice(end), start: at, end: at };
}
