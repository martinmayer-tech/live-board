/** The lists of icons and emoji, as the build writes them into files that load on demand (ADR-0144). */

/** A name, more words to find it by, and the lines of an icon or the emoji itself. */
export type Choice = readonly [name: string, words: string, value: string];

type Attributes = Readonly<Record<string, string | number>>;
export type IconNodes = readonly (readonly [tag: string, attributes: Attributes])[];

const round = (value: number): string => String(Math.round(value * 1000) / 1000);

/** One path for a shape of an icon file, since a board stores an icon as path data alone. */
function pathOf([tag, given]: IconNodes[number]): string {
  const at = (name: string): number => Number(given[name] ?? 0);
  const ring = (cx: number, cy: number, rx: number, ry: number): string =>
    `M${round(cx - rx)} ${round(cy)}a${round(rx)} ${round(ry)} 0 1 0 ${round(2 * rx)} 0a${round(rx)} ${round(ry)} 0 1 0 ${round(-2 * rx)} 0z`;
  switch (tag) {
    case "path": return String(given["d"]);
    case "line": return `M${at("x1")} ${at("y1")}L${at("x2")} ${at("y2")}`;
    case "circle": return ring(at("cx"), at("cy"), at("r"), at("r"));
    case "ellipse": return ring(at("cx"), at("cy"), at("rx"), at("ry"));
    case "polyline": return `M${String(given["points"]).trim().replace(/[\s,]+/g, " ")}`;
    case "polygon": return `M${String(given["points"]).trim().replace(/[\s,]+/g, " ")}z`;
    case "rect": {
      const [x, y, w, h] = [at("x"), at("y"), at("width"), at("height")];
      const r = Math.min(Number(given["rx"] ?? given["ry"] ?? 0), w / 2, h / 2);
      if (!r) return `M${x} ${y}h${w}v${h}h${-w}z`;
      const corner = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${round(dx)} ${round(dy)}`;
      return `M${round(x + r)} ${y}h${round(w - 2 * r)}${corner(r, r)}v${round(h - 2 * r)}${corner(-r, r)}h${round(2 * r - w)}${corner(-r, -r)}v${round(2 * r - h)}${corner(r, -r)}z`;
    }
    default: throw new Error(`no path for ${tag}`);
  }
}

const FIRST_MOVE = /^m\s*([+-]?(?:\d+\.?\d*|\.\d+))[\s,]*([+-]?(?:\d+\.?\d*|\.\d+))[\s,]*/;

/** Starts a path with an absolute move, so the part before it never shifts it. More numbers after that move are lines. */
const standing = (path: string): string => path.trim().replace(FIRST_MOVE, (move: string, x: string, y: string, at: number, all: string) => `M${x} ${y}${/^[\d+.-]/.test(all.slice(at + move.length)) ? "l" : ""}`);

/** The path data of a whole icon. */
export const iconPath = (nodes: IconNodes): string => nodes.map((node) => standing(pathOf(node))).join("");

const readable = (name: string): string => name.replaceAll("-", " ");

/** Every icon by name. */
export function iconChoices(nodes: Readonly<Record<string, IconNodes>>, tags: Readonly<Record<string, readonly string[]>>): Choice[] {
  return Object.entries(nodes).map(([name, parts]) => [readable(name), (tags[name] ?? []).join(" "), iconPath(parts)]);
}

/** Every emoji in the order of the Unicode list. */
export function emojiChoices(names: Readonly<Record<string, { name: string }>>, words: Readonly<Record<string, readonly string[]>>): Choice[] {
  return Object.entries(names).map(([emoji, { name }]) => {
    const more = new Set((words[emoji] ?? []).map((word) => word.replaceAll("_", " ")));
    more.delete(name);
    return [name, [...more].join(" "), emoji];
  });
}

/** The choices that hold every word of the search. Those with the words in their name come first. */
export function findChoices(choices: readonly Choice[], search: string, most: number): Choice[] {
  const wanted = search.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (text: string, word: string) => text.toLowerCase().split(" ").some((part) => part.startsWith(word));
  const inName = choices.filter(([name]) => wanted.every((word) => has(name, word)));
  const named = new Set(inName);
  const other = wanted.length ? choices.filter((choice) => !named.has(choice) && wanted.every((word) => has(`${choice[0]} ${choice[1]}`, word))) : [];
  return [...inName, ...other].slice(0, most);
}
