import type { Language } from "board-model";

/** What a run of letters in code is. Each has its own colour (ADR-0144). */
export type CodePart = "plain" | "comment" | "string" | "number" | "keyword";
export interface CodeRun {
  part: CodePart;
  text: string;
}

const C_LIKE = "break case catch class const continue default do else enum extends false finally for if import in new null return static super switch this throw true try void while";
const SCRIPT = `${C_LIKE} as async await debugger delete export from function get instanceof let of set typeof undefined var with yield`;
const WORDS: Partial<Record<Language, string>> = {
  javascript: SCRIPT,
  typescript: `${SCRIPT} abstract any boolean declare implements interface is keyof never number private protected public readonly satisfies string type unknown`,
  java: `${C_LIKE} abstract boolean byte char double final float implements instanceof int interface long package private protected public record short synchronized throws var`,
  csharp: `${C_LIKE} abstract async await base bool byte char decimal delegate double event float foreach get int interface internal is namespace object out override params private protected public readonly record ref sealed set string struct using var virtual where`,
  cpp: `${C_LIKE} auto bool char constexpr delete double explicit float friend include inline int long namespace noexcept nullptr operator private protected public short signed sizeof std struct template typedef typename union unsigned using virtual`,
  go: "break case chan const continue default defer else error fallthrough false for func go goto if import int interface map nil package range return select string struct switch true type var",
  rust: "as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self static struct super trait true type unsafe use where while",
  php: `${C_LIKE} abstract array as echo elseif endif fn foreach function global implements include interface namespace private protected public readonly require trait use var`,
  python: "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda match None nonlocal not or pass raise return self True try while with yield",
  ruby: "and begin break case class def do else elsif end ensure false for if in module next nil not or raise rescue return self super then true unless until when while yield",
  shell: "case do done echo elif else esac exit export fi for function if in local return set then while",
  sql: "add all alter and as asc avg begin between by case check column commit constraint count create cross default delete desc distinct drop else end exists false foreign from full group having in index inner insert into is join key left like limit max min not null offset on or order outer primary references returning right rollback select set sum table then true union unique update using values view when where with",
  json: "true false null",
  yaml: "true false null yes no",
  css: "important from to and not only screen",
};
const HASH = "#[^\\n]*";
const SLASH = "\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)";
const COMMENTS: Partial<Record<Language, string>> = {
  python: HASH, ruby: HASH, yaml: HASH, shell: HASH, php: `${SLASH}|${HASH}`,
  sql: "--[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)", html: "<!--[\\s\\S]*?(?:-->|$)", css: "\\/\\*[\\s\\S]*?(?:\\*\\/|$)", json: "(?!)",
};
const QUOTED = `"(?:\\\\[\\s\\S]|[^"\\\\\\n])*"?|'(?:\\\\[\\s\\S]|[^'\\\\\\n])*'?`;
const STRINGS: Partial<Record<Language, string>> = {
  javascript: `\`(?:\\\\[\\s\\S]|[^\`\\\\])*\`?|${QUOTED}`,
  typescript: `\`(?:\\\\[\\s\\S]|[^\`\\\\])*\`?|${QUOTED}`,
  go: `\`[^\`]*\`?|${QUOTED}`,
  python: `"""[\\s\\S]*?(?:"""|$)|'''[\\s\\S]*?(?:'''|$)|${QUOTED}`,
  // A lifetime starts with the same mark as a letter.
  rust: `"(?:\\\\[\\s\\S]|[^"\\\\])*"?|'(?:\\\\.|[^'\\\\\\n])'`,
  // Outside a tag, a quote mark is an apostrophe.
  html: `(?<==)(?:"[^"]*"?|'[^']*'?)`,
};
const NUMBER = "\\b(?:0x[\\da-f_]+|\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?)\\w*";

const readers = new Map<Language, { pattern: RegExp; words: ReadonlySet<string> }>();

function readerOf(language: Language): { pattern: RegExp; words: ReadonlySet<string> } {
  const known = readers.get(language);
  if (known) return known;
  const number = language === "css" ? `#[\\da-f]{3,8}\\b|${NUMBER}` : NUMBER;
  const word = language === "html" ? "<\\/?[\\w-]+|\\/?>" : language === "css" ? "@?[\\w-]+" : "[\\p{L}_$][\\p{L}\\p{N}_$]*";
  const pattern = new RegExp(`(?<comment>${COMMENTS[language] ?? SLASH})|(?<string>${STRINGS[language] ?? QUOTED})|(?<number>${number})|(?<word>${word})`, "giu");
  const reader = { pattern, words: new Set((WORDS[language] ?? "").split(" ")) };
  readers.set(language, reader);
  return reader;
}

/** Splits code into runs of one colour each. It reads words and marks alone, so it never fails on code that is wrong. */
export function codeRuns(code: string, language: Language): CodeRun[] {
  if (language === "text") return code ? [{ part: "plain", text: code }] : [];
  const { pattern, words } = readerOf(language);
  const runs: CodeRun[] = [];
  const add = (part: CodePart, text: string) => {
    const last = runs.at(-1);
    if (!text) return;
    if (last?.part === part) last.text += text;
    else runs.push({ part, text });
  };
  let end = 0;
  for (const match of code.matchAll(pattern)) {
    const { comment, string, number, word = "" } = match.groups ?? {};
    add("plain", code.slice(end, match.index));
    const known = language === "html" || word.startsWith("@") || words.has(language === "sql" ? word.toLowerCase() : word);
    add(comment ? "comment" : string ? "string" : number ? "number" : known ? "keyword" : "plain", match[0]);
    end = match.index + match[0].length;
  }
  add("plain", code.slice(end));
  return runs;
}
