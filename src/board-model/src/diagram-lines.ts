import type { LineHead } from "./elements.ts";

/** What the diagram languages share: lines, words, names, and arrows (ADR-0151). */
export interface Statement {
  text: string;
  line: number;
}

export const NAME = /^[\p{L}\p{N}_]+(?:[-.][\p{L}\p{N}_]+)*/u;

/** The lines of a text with their numbers, without blank ones. */
export const linesOf = (text: string): Statement[] =>
  text.split(/\r\n|\r|\n/).map((line, i) => ({ text: line.trim(), line: i + 1 })).filter((part) => part.text !== "");

export const words = (text: string): string => text.trim().replace(/^(["`])(.*)\1$/s, "$2").replace(/<br\s*\/?>|\\n/gi, "\n").trim();

/** How each end of an arrow looks. The start of a line reads the same signs the other way round. */
const HEADS: readonly [RegExp, LineHead][] = [
  [/^(?:<\|{1,2}|\|>|\^)$/, "hollowTriangle"],
  [/^(?:<{1,2}|>{1,2}|\)|\()$/, "arrow"],
  [/^\*$/, "diamond"],
  [/^o$/, "hollowDiamond"],
  [/^(?:\+|#|0)$/, "circle"],
  [/^x$/, "bar"],
  [/^(?:\}.?|.?\{)$/, "many"],
  [/^(?:\|[o|]|[o|]\|)$/, "bar"],
];
const headOf = (sign: string): LineHead => HEADS.find(([pattern]) => pattern.test(sign))?.[1] ?? "none";

/** One end: words in quotes or brackets, a name, or the start point of a state diagram. */
const END = /^(?:\[\*\]|"[^"]+"|`[^`]+`|\[[^\]]+\]|\(\)\s*(?:"[^"]+"|[\p{L}\p{N}_]+)|\([^)]+\)|:[^:]+:|[\p{L}\p{N}_$]+(?:(?:::|[.~])[\p{L}\p{N}_$]+)*~?)/u;
/** The same with hyphens, as the names of entities have them. */
const ENTITY = /^(?:"[^"]+"|[\p{L}\p{N}_]+(?:-[\p{L}\p{N}_]+)*)/u;
const START_SIGN = /^(?:<\|{1,2}|<<|<|\*|[o0x](?=[-.=])|\+|#|\^|\}[o|]|\|[o|]|\})/;
const LINE_SIGN = /^(?:[-.=]+(?:\[[^\]]*\])?(?:(?:left|right|up|down|le|ri|do|[lrud])(?=[-.=]))?[-.=]*)/;
const END_SIGN = /^(?:\|>|>>|>|\*|[o0x](?=[\s"]|$)|\+|#|\^|[o|]\{|[o|]\||\{)/;
const CARD = /^"([^"]*)"/;

export interface Relation {
  from: string;
  to: string;
  text: string;
  dashed: boolean;
  heads: [LineHead, LineHead];
}

/** Reads `A "1" --> "many" B : words`. Undefined for a line that is no relation. */
export function readRelation(text: string, entity = false): Relation | undefined {
  let rest = text;
  const take = (pattern: RegExp): string | undefined => {
    const found = pattern.exec(rest);
    if (!found) return undefined;
    rest = rest.slice(found[0].length).trimStart();
    return found[0];
  };
  const end = entity ? ENTITY : END;
  const from = take(end);
  if (from === undefined) return undefined;
  const many = take(CARD);
  const startSign = take(START_SIGN) ?? "";
  const line = take(LINE_SIGN);
  if (line === undefined) return undefined;
  const endSign = take(END_SIGN) ?? "";
  const few = take(CARD);
  const to = take(end);
  if (to === undefined) return undefined;
  const label = /^(?::::?[\w-]+\s*)?(?::\s*(.*))?$/s.exec(rest);
  if (!label) return undefined;
  const cards = [many, few].map((card) => (card ? words(card) : ""));
  // PlantUML points the way to read a label with < or >.
  const named = words((label[1] ?? "").replace(/^<\s|\s>$/, ""));
  return { from, to, text: [cards[0], named, cards[1]].filter(Boolean).join(cards[0] || cards[1] ? "  " : ""), dashed: line.includes("."), heads: [headOf(startSign), headOf(endSign)] };
}
