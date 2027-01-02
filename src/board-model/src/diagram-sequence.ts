import { sizeOfWords, type Diagram } from "./diagram-graph.ts";
import { words, type Statement } from "./diagram-lines.ts";
import type { LineHead, ShapeName } from "./elements.ts";
import type { ItemPatch } from "./items.ts";

/** Reads who says what to whom, in Mermaid and PlantUML, and draws it down the page (ADR-0151). */
export const MAX_ACTORS = 30;
export const MAX_STEPS = 300;
const MAX_LINE = 2000;

interface Actor {
  text: string;
  shape: ShapeName;
}
type Step =
  | { kind: "message"; from: string; to: string; text: string; dashed: boolean; heads: [LineHead, LineHead] }
  | { kind: "note"; over: string[]; side: "left" | "right" | "over"; text: string }
  | { kind: "open"; text: string }
  | { kind: "part"; text: string }
  | { kind: "close" }
  | { kind: "rule"; text: string };

const WHO = `"[^"]+"|[\\p{L}\\p{N}_.@]+(?:[ -][\\p{L}\\p{N}_.@]+)*?`;
const ACTOR = new RegExp(`^(?:create\\s+)?(participant|actor|boundary|control|entity|database|collections|queue|create)\\s+(${WHO})(?:\\s+as\\s+(.+?))?\\s*(?:<<[^>]+>>)?\\s*(?:order\\s+\\d+)?\\s*(?:#\\w+)?$`, "iu");
const SHAPES: Readonly<Record<string, ShapeName>> = { actor: "person", database: "cylinder", collections: "documents", queue: "storedData" };
const MESSAGE = new RegExp(`^(${WHO}|\\[|\\?)?\\s*(<<|<|[xo]<|[xo](?=-)|\\(|/|\\\\)?(-{1,2})(?:\\[[^\\]]*\\])?(-{0,2})(>>|>|x|o|\\)|\\\\{1,2}|/{1,2})?([xo](?=\\s))?\\s*([+*!-]{0,2})\\s*(${WHO}|\\]|\\?)?\\s*(?:(?:\\+\\+|--|\\*\\*|!!)\\s*)?(?:#\\w+\\s*)?(?::\\s*(.*))?$`, "iu");
const OPEN = /^(loop|alt|opt|par|critical|break|rect|group|box|par_over|ref over)\b\s*(.*)$/i;
const PART = /^(?:else|and|option|also)\b\s*(.*)$/i;
const NOTE = new RegExp(`^(?:note|hnote|rnote)\\s+(left of|right of|over|left|right|across)\\s*((?:${WHO})(?:\\s*,\\s*(?:${WHO}))*)?\\s*(?:#\\w+\\s*)?(?::\\s*(.*))?$`, "iu");
/** A participant may have one of these words as its name, so no arrow may follow. */
const SKIP = /^(?:accTitle|accDescr|!|'|%%|\.\.\.|\|\||(?:autonumber|activate|deactivate|destroy|title|skinparam|hide|show|scale|header|footer|caption|newpage|links?|properties|details)(?:\s+[^\s<-]|$))/i;
const RULE = /^==+\s*(.*?)\s*==+$/;

/** True for a line that only a sequence has. */
export const isSequenceLine = (line: string): boolean => /^(?:participant|autonumber|activate|boundary|control|collections)\b/i.test(line) || RULE.test(line);

/** In Mermaid, a line that ends in one `>` has no head. */
export function readSequence(lines: readonly Statement[], mermaid = false): Diagram {
  const actors = new Map<string, Actor>();
  const steps: Step[] = [];
  const who = (raw: string): string => {
    const id = words(raw);
    if (!actors.has(id)) actors.set(id, { text: id, shape: "round" });
    return id;
  };
  /** The blocks that are open. A box of participants draws nothing. */
  const open: boolean[] = [];
  let note: Extract<Step, { kind: "note" }> | undefined;
  let last: { from: string; to: string } | undefined;
  for (const { text, line } of lines) {
    if (text.length > MAX_LINE) return { problem: `line ${line} is too long` };
    if (note) {
      if (/^(?:end ?|end[hr])note$/i.test(text)) note = undefined;
      else note.text += `${note.text && "\n"}${text}`;
      continue;
    }
    const noted = NOTE.exec(text);
    if (noted) {
      const where = (noted[1] as string).toLowerCase();
      const over = noted[2] ? noted[2].split(",").map((name) => who(name.trim())) : last ? [where === "left" ? last.from : last.to] : [...actors.keys()].slice(0, 1);
      if (over.length === 0) return { problem: `line ${line} is a note without a participant` };
      const step = { kind: "note" as const, over, side: where.startsWith("left") ? ("left" as const) : where.startsWith("right") ? ("right" as const) : ("over" as const), text: words(noted[3] ?? "") };
      steps.push(step);
      if (noted[3] === undefined) note = step;
      continue;
    }
    const actor = ACTOR.exec(text);
    if (actor) {
      const [, kind = "", first = "", second] = actor;
      // Mermaid writes the id first, and PlantUML may write the words first.
      const [id, name] = second === undefined ? [words(first), words(first)] : first.startsWith('"') ? [words(second), words(first)] : [words(first), words(second)];
      actors.set(id, { text: name, shape: SHAPES[kind.toLowerCase()] ?? "round" });
      continue;
    }
    const rule = RULE.exec(text);
    if (rule) {
      steps.push({ kind: "rule", text: rule[1] as string });
      continue;
    }
    if (/^end(?: box)?$/i.test(text)) {
      if (open.length === 0) return { problem: `line ${line} closes nothing` };
      if (open.pop()) steps.push({ kind: "close" });
      continue;
    }
    const back = /^return(?!\s*[-<])\b\s*(.*)$/i.exec(text);
    if (back && last) {
      steps.push({ kind: "message", from: last.to, to: last.from, text: words(back[1] as string), dashed: true, heads: ["none", "arrow"] });
      continue;
    }
    if (SKIP.test(text)) continue;
    const message = MESSAGE.exec(text);
    if (message && (message[1] || message[8])) {
      const [, a, left, dash = "", more = "", right, cross, , b, said = ""] = message;
      const [from, to] = [a === undefined || a === "[" || a === "?" ? who(b as string) : who(a), b === undefined || b === "]" || b === "?" ? who(a as string) : who(b)];
      const sign = (end: string | undefined): LineHead => (end === undefined || (mermaid && end === ">") ? "none" : end.startsWith("x") ? "bar" : end.startsWith("o") ? "circle" : "arrow");
      steps.push({ kind: "message", from, to, text: words(said), dashed: dash.length + more.length > 1, heads: [sign(left), cross ? sign(cross) : sign(right)] });
      last = { from, to };
    } else {
      const part = PART.exec(text);
      const block = OPEN.exec(text);
      if (part && open.length) steps.push({ kind: "part", text: words(part[1] as string) });
      else if (block) {
        const kind = (block[1] as string).toLowerCase();
        const shown = kind !== "box" && kind !== "rect";
        open.push(shown);
        if (shown) steps.push({ kind: "open", text: [kind === "group" ? "" : kind, words(block[2] as string)].filter(Boolean).join(": ") });
      } else return { problem: `line ${line} is not a message` };
    }
  }
  if (steps.length > MAX_STEPS || actors.size > MAX_ACTORS) return { problem: `a sequence holds at most ${MAX_ACTORS} participants and ${MAX_STEPS} steps` };
  if (note) return { problem: "a note has no end" };
  if (open.length) return { problem: "a block has no end" };
  return actors.size ? drawSequence(actors, steps) : { problem: "the text holds no participant" };
}

const LETTER = 7.5;
const HEAD = 80;
const STEP = 56;
const LOOP = { w: 48, h: 28 };
const PAD = 24;
const QUIET = "#5b616b";

function drawSequence(actors: ReadonlyMap<string, Actor>, steps: readonly Step[]): Diagram {
  const ids = [...actors.keys()];
  const at = new Map(ids.map((id, i) => [id, i]));
  const boxes = [...actors.values()].map(({ text, shape }) => (shape === "person" ? { w: Math.max(80, sizeOfWords(text).w), h: HEAD } : sizeOfWords(text, [1, 1], 180)));
  const tall = Math.max(HEAD, ...boxes.map(({ h }) => h));
  // Each gap is as wide as the words that cross it.
  const gaps = ids.slice(1).map((_, i) => ((boxes[i] as { w: number }).w + (boxes[i + 1] as { w: number }).w) / 2 + 40);
  for (const step of steps) {
    if (step.kind !== "message") continue;
    const [a, b] = [at.get(step.from) as number, at.get(step.to) as number].sort((x, y) => x - y) as [number, number];
    const wide = Math.min(160, step.text.length * LETTER) + 48;
    const need = a === b ? wide + LOOP.w : wide / (b - a);
    for (let i = a; i < Math.max(b, a + 1) && i < gaps.length; i++) gaps[i] = Math.max(gaps[i] as number, need);
  }
  const middles: number[] = [];
  let x = (boxes[0] as { w: number }).w / 2 + PAD;
  ids.forEach((_, i) => {
    middles.push(x);
    x += gaps[i] ?? 0;
  });
  const middle = (id: string): number => middles[at.get(id) as number] as number;
  const [left, right] = [0, (middles.at(-1) as number) + Math.max((boxes.at(-1) as { w: number }).w / 2, 100) + PAD];
  const [back, front]: [ItemPatch[], ItemPatch[]] = [[], []];
  const line = (fromX: number, fromY: number, toX: number, toY: number, more: ItemPatch): ItemPatch => ({ kind: "connector", route: "straight", fromX, fromY, toX, toY, endHead: "none", ...more });
  const label = (text: string, labelX: number, y: number): ItemPatch => ({ kind: "text", text, x: labelX, y, w: Math.max(40, Math.min(right - labelX, text.length * LETTER + 24)), h: 24, fontSize: 13, textColour: QUIET });
  const open: { y: number; depth: number; text: string }[] = [];
  let y = tall + 48;
  for (const step of steps) {
    if (step.kind === "message") {
      const [from, to] = [middle(step.from), middle(step.to)];
      const look = { text: step.text, dashed: step.dashed, startHead: step.heads[0], endHead: step.heads[1], fontSize: 13 };
      if (from === to) {
        front.push(line(from, y, to, y + LOOP.h, { ...look, bends: `${Math.round(from + LOOP.w)},${y} ${Math.round(from + LOOP.w)},${y + LOOP.h}` }));
        y += LOOP.h;
      } else front.push(line(from, y, to, y, look));
      y += STEP;
    } else if (step.kind === "note") {
      const places = step.over.map(middle);
      const { w, h } = sizeOfWords(step.text, [1, 1], 180);
      const wide = step.side === "over" ? Math.max(w, Math.max(...places) - Math.min(...places) + 80) : w;
      const noteX = step.side === "right" ? Math.max(...places) + 16 : step.side === "left" ? Math.min(...places) - 16 - wide : (Math.min(...places) + Math.max(...places) - wide) / 2;
      front.push({ kind: "shape", shape: "noteCorner", fill: "#fff3b0", text: step.text, fontSize: 13, x: Math.round(noteX), y: y - 20, w: Math.round(wide), h });
      y += h + 24;
    } else if (step.kind === "open") {
      open.push({ y: y - 24, depth: open.length, text: step.text });
      y += 32;
    } else if (step.kind === "part") {
      back.push(line(left + 8 * open.length, y - 20, right - 8 * open.length, y - 20, { dashed: true, stroke: QUIET, strokeWidth: 1 }), label(step.text || "else", left + 8 * open.length + 8, y - 16));
      y += 36;
    } else if (step.kind === "close") {
      const block = open.pop() as (typeof open)[number];
      const inset = 8 * (block.depth + 1);
      back.unshift({ kind: "shape", shape: "rect", fill: "none", stroke: QUIET, strokeWidth: 1, x: left + inset, y: block.y, w: right - left - 2 * inset, h: y - block.y - 16 }, label(block.text, left + inset + 8, block.y + 4));
      y += 16;
    } else {
      back.push(line(left, y - 12, right, y - 12, { stroke: QUIET, strokeWidth: 2, text: step.text, fontSize: 13 }));
      y += 32;
    }
  }
  const heads = ids.map((_, i): ItemPatch => {
    const [{ w, h }, { text, shape }] = [boxes[i] as { w: number; h: number }, actors.get(ids[i] as string) as Actor];
    return { id: `box${i}`, kind: "shape", shape, text, fill: shape === "person" ? "#d9c2ff" : "#ffffff", x: Math.round((middles[i] as number) - w / 2), y: tall - h, w, h };
  });
  const lives = ids.map((_, i): ItemPatch => line(0, 0, middles[i] as number, y, { from: `box${i}`, fromSide: "bottom", dashed: true, stroke: QUIET, strokeWidth: 1 }));
  return { items: [...lives, ...back, ...heads, ...front], w: right - left, h: y };
}
