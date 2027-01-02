/** A small reader of XML for files from other tools (ADR-0151). It knows no outside entities, so a file can't pull in others. */
export interface XmlNode {
  name: string;
  attrs: Readonly<Record<string, string>>;
  children: (XmlNode | string)[];
}

const NAMED: Readonly<Record<string, string>> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " " };
const MAX_DEPTH = 200;

/** Replaces the signs such as `&amp;` and `&#10;` by their letters. */
export const decodeEntities = (text: string): string =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{1,8}));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name) return NAMED[name.toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : Number.parseInt(hex as string, 16);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code < 0xe000) ? String.fromCodePoint(code) : "";
  });

/** The root of an XML text, or undefined for text that isn't XML. */
export function parseXml(text: string): XmlNode | undefined {
  const root: XmlNode = { name: "", attrs: {}, children: [] };
  const open: XmlNode[] = [root];
  let at = 0;
  const add = (words: string) => {
    const top = open.at(-1) as XmlNode;
    if (words && top !== root) top.children.push(words);
  };
  /** The place after the next `end`, or -1. */
  const after = (end: string, from: number) => {
    const found = text.indexOf(end, from);
    return found < 0 ? -1 : found + end.length;
  };
  while (at < text.length) {
    const next = text.indexOf("<", at);
    add(decodeEntities(text.slice(at, next < 0 ? undefined : next)));
    if (next < 0) break;
    if (text.startsWith("<!--", next)) at = after("-->", next);
    else if (text.startsWith("<![CDATA[", next)) {
      at = after("]]>", next);
      if (at > 0) add(text.slice(next + 9, at - 3));
    } else if (text.startsWith("<?", next)) at = after("?>", next);
    // A document type may hold entities that unfold without end.
    else if (text.startsWith("<!", next)) return undefined;
    else {
      const tag = /^<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/.exec(text.slice(next, endOfTag(text, next)));
      if (!tag) return undefined;
      const [whole, closing, name = "", attrs = "", empty] = tag;
      at = next + whole.length;
      if (closing) {
        if (open.length === 1 || open.pop()?.name !== name) return undefined;
        continue;
      }
      const values = [...attrs.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, key = "", a, b]): [string, string] => [key, decodeEntities(a ?? b ?? "")]);
      const node: XmlNode = { name, attrs: Object.fromEntries(values), children: [] };
      (open.at(-1) as XmlNode).children.push(node);
      if (!empty) open.push(node);
      if (open.length > MAX_DEPTH) return undefined;
    }
    if (at < 0) return undefined;
  }
  const [first] = childrenOf(root);
  return open.length === 1 ? first : undefined;
}

/** The place after the `>` that ends a tag. Values in quotes may hold one too. */
function endOfTag(text: string, from: number): number {
  let quote = "";
  for (let i = from; i < text.length; i++) {
    const letter = text[i] as string;
    if (quote) quote = letter === quote ? "" : quote;
    else if (letter === '"' || letter === "'") quote = letter;
    else if (letter === ">") return i + 1;
  }
  return text.length;
}

export const childrenOf = (node: XmlNode | undefined, name?: string): XmlNode[] => (node?.children ?? []).filter((child): child is XmlNode => typeof child !== "string" && (name === undefined || child.name === name));
export const childOf = (node: XmlNode | undefined, name: string): XmlNode | undefined => childrenOf(node, name)[0];

/** Every word inside a node. */
export const textOf = (node: XmlNode | undefined): string => (node?.children ?? []).map((child) => (typeof child === "string" ? child : textOf(child))).join("");
