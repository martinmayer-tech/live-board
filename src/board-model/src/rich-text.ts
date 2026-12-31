/** Some characters of a line that look alike. */
export interface TextRun {
  text: string;
  bold?: true;
  italic?: true;
  /** The web address that these characters open. */
  href?: string;
}

/** One line as its writer broke it. `mark` is the dot or the number of a list. */
export interface TextLine {
  mark: string;
  /** How deep the list lies in others, from 0 to 3. */
  level: number;
  runs: TextRun[];
}

const MAX_LEVEL = 3;
const LIST = /^(\s*)(?:([-*•])|(\d{1,3}[.)]))\s+(?=\S)/;
/**
 * A named link, a web address, bold, and italic. A mark touches the words that it holds, and a single star touches no
 * letter on its outer side, so sums such as 2*3*4 stay as they are (ADR-0135).
 */
const MARKS = new RegExp(
  [
    String.raw`\[(?<name>[^\[\]\n]{1,200})\]\((?<named>https?:\/\/[^\s()<>"]+)\)`,
    String.raw`(?<bare>https?:\/\/[^\s<>"]+)`,
    String.raw`\*\*(?=\S)(?<bold>.+?)(?<=\S)\*\*(?!\*)`,
    String.raw`(?<![\p{L}\p{N}*])\*(?=[^\s*])(?<italic>[^*]+?)(?<=\S)\*(?![\p{L}\p{N}*])`,
  ].join("|"),
  "giu",
);

/** An address without the full stop or bracket of the sentence around it. */
function trimAddress(address: string): string {
  let end = address.length;
  for (;;) {
    const last = address[end - 1] as string;
    const opened = address.slice(0, end).split("(").length;
    const closed = address.slice(0, end).split(")").length;
    if (/[.,;:!?'*\]]/.test(last) || (last === ")" && closed > opened)) end--;
    else return address.slice(0, end);
  }
}

type Look = Omit<TextRun, "text">;

function runsOf(text: string, look: Look): TextRun[] {
  const runs: TextRun[] = [];
  const add = (words: string, more: Look = {}) => {
    if (words) runs.push({ text: words, ...look, ...more });
  };
  let at = 0;
  MARKS.lastIndex = 0;
  for (let match = MARKS.exec(text); match; match = MARKS.exec(text)) {
    const { name, named, bare, bold, italic } = match.groups as Record<string, string | undefined>;
    let next = match.index + match[0].length;
    add(text.slice(at, match.index));
    if (named) add(name as string, { href: named });
    else if (bare) {
      const href = trimAddress(bare);
      next = match.index + href.length;
      add(href, { href });
    } else runs.push(...runsOf((bold ?? italic) as string, { ...look, ...(bold ? { bold: true } : { italic: true }) }));
    at = next;
    // The inner call used the same pattern, so its place goes back here.
    MARKS.lastIndex = next;
  }
  add(text.slice(at));
  return runs;
}

/** The text of an object as styled lines. Text that holds no mark comes back as it is. */
export function parseText(text: string): TextLine[] {
  return text.split(/\r\n|\r|\n/).map((line) => {
    const list = LIST.exec(line);
    if (!list) return { mark: "", level: 0, runs: runsOf(line, {}) };
    const [start, space = "", dot, number] = list;
    const level = Math.min(MAX_LEVEL, Math.floor(space.replaceAll("\t", "  ").length / 2));
    return { mark: dot ? "•" : (number as string), level, runs: runsOf(line.slice(start.length), {}) };
  });
}

/** True when a page must draw more than one look or a list. */
export const isStyled = (lines: readonly TextLine[]): boolean => lines.some(({ mark, runs }) => mark !== "" || runs.some((run) => run.bold || run.italic || run.href));

/** The words alone, for a list, a search, or a screen reader. */
export const plainText = (text: string): string =>
  parseText(text).map(({ mark, runs }) => [mark, runs.map((run) => run.text).join("")].filter(Boolean).join(" ")).join("\n");

/** Each web address in a text once, with the words that name it. */
export function linksIn(text: string): { href: string; name: string }[] {
  const links = new Map<string, string>();
  for (const { runs } of parseText(text)) for (const { href, text: name } of runs) if (href && !links.has(href)) links.set(href, name);
  return [...links].map(([href, name]) => ({ href, name }));
}
