/** Some characters of a line that look alike. */
export interface TextRun {
  text: string;
  bold?: true;
  italic?: true;
  /** Only a document holds code and struck words (ADR-0149). */
  code?: true;
  strike?: true;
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
export const LIST = /^(\s*)(?:([-*•])|(\d{1,3}[.)]))\s+(?=\S)/;
/**
 * A named link, a web address, bold, and italic. A mark touches the words that it holds, and a single star touches no
 * letter on its outer side, so sums such as 2*3*4 stay as they are (ADR-0135).
 */
const SHARED_MARKS = [
  String.raw`\[(?<name>[^\[\]\n]{1,200})\]\((?<named>https?:\/\/[^\s()<>"]+)\)`,
  String.raw`(?<bare>https?:\/\/[^\s<>"]+)`,
  String.raw`\*\*(?=\S)(?<bold>.+?)(?<=\S)\*\*(?!\*)`,
  String.raw`(?<![\p{L}\p{N}*])\*(?=[^\s*])(?<italic>[^*]+?)(?<=\S)\*(?![\p{L}\p{N}*])`,
];
const MARKS = new RegExp(SHARED_MARKS.join("|"), "giu");
/** What a document reads beside those: a sign after a backslash, code, struck words, and the underlines of Markdown. */
const DOC_MARKS = new RegExp(
  [
    String.raw`\\(?<sign>[!-\/:-@\[-\x60\{-~])`,
    "`(?<code>[^`\\n]+)`",
    String.raw`~~(?=\S)(?<strike>.+?)(?<=\S)~~`,
    String.raw`(?<![\p{L}\p{N}_])__(?=\S)(?<strong>.+?)(?<=\S)__(?![\p{L}\p{N}_])`,
    String.raw`(?<![\p{L}\p{N}_])_(?=[^\s_])(?<lean>[^_]+?)(?<=\S)_(?![\p{L}\p{N}_])`,
    // A picture shows as a link with its description.
    String.raw`!(?=\[[^\[\]\n]{1,200}\]\(https?:)(?<picture>)`,
    ...SHARED_MARKS,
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

function runsOf(text: string, look: Look, marks = MARKS): TextRun[] {
  const runs: TextRun[] = [];
  const add = (words: string, more: Look = {}) => {
    if (words) runs.push({ text: words, ...look, ...more });
  };
  let at = 0;
  marks.lastIndex = 0;
  for (let match = marks.exec(text); match; match = marks.exec(text)) {
    const { name, named, bare, bold, italic, sign, code, strike, strong, lean, picture } = match.groups as Record<string, string | undefined>;
    let next = match.index + match[0].length;
    add(text.slice(at, match.index));
    if (picture !== undefined) {
      // The mark goes, and the link behind it stays.
    } else if (sign) add(sign);
    else if (code) add(code, { code: true });
    else if (strike) runs.push(...runsOf(strike, { ...look, strike: true }, marks));
    else if (named) add(name as string, { href: named });
    else if (bare) {
      const href = trimAddress(bare);
      next = match.index + href.length;
      add(href, { href });
    } else runs.push(...runsOf((bold ?? strong ?? italic ?? lean) as string, { ...look, ...((bold ?? strong) ? { bold: true } : { italic: true }) }, marks));
    at = next;
    // The inner call used the same pattern, so its place goes back here.
    marks.lastIndex = next;
  }
  add(text.slice(at));
  return runs;
}

/** A longer line shows its marks as they are, because the search for them takes ever longer. */
export const MAX_MARKED_LINE = 4000;
/** One line of a document as runs. */
export const docRuns = (text: string): TextRun[] => (text.length > MAX_MARKED_LINE ? [{ text }] : runsOf(text, {}, DOC_MARKS));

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
