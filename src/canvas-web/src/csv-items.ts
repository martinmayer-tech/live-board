import { MAX_EFFORT, cellsOf, cutText, joinSteps, joinTags, noteItem, plainDoc, plainText, stepsOf, tagsOf, visibleName, type BoardItem, type Status } from "board-model";
import { STATUS_LOOK, type CardItem } from "./card-layout.ts";
import { HIDDEN_TEXT } from "./board-session.ts";
import { kindOf } from "./describe-items.ts";
import { holds } from "./geometry.ts";
import { tableItem } from "./paste-text.ts";
import { NOTE_COLOURS } from "./style-fields.ts";

/** Rows of a file as objects of the board, and objects as rows (ADR-0152). */
export type RowKind = "table" | "notes" | "tasks";
export type Rows = readonly (readonly string[])[];
export const MAX_ROW_ITEMS = 500;
const GAP = 16;
const NOTE = { w: 200, h: 120 };
const CARD = { w: 240, h: 120 };

const FIELDS = {
  text: ["text", "title", "name", "task", "note", "summary", "idea", "content", "words"],
  colour: ["colour", "color"],
  tags: ["tags", "tag", "labels", "label", "categories", "category"],
  author: ["author", "written by", "creator"],
  status: ["status", "state", "column", "stage"],
  person: ["person", "assignee", "assigned to", "owner", "who"],
  start: ["start", "start date", "starts", "begin"],
  due: ["due", "due date", "deadline", "end", "end date", "date"],
  points: ["points", "effort", "estimate", "story points"],
  steps: ["steps", "subtasks", "checklist"],
} as const;
type Field = keyof typeof FIELDS;
/** What a file of ours says about the place of an object, which means nothing on another board. */
const PLACES = new Set(["kind", "frame", "x", "y"]);
const plain = (name: string): string => name.trim().toLowerCase().replace(/[_-]+/g, " ");

/** The columns whose names say what they hold. The first one of each kind counts. */
function fieldsOf(names: readonly string[]): Map<Field, number> {
  const found = new Map<Field, number>();
  names.forEach((name, at) => {
    const field = (Object.keys(FIELDS) as Field[]).find((key) => (FIELDS[key] as readonly string[]).includes(plain(name)));
    if (field && !found.has(field)) found.set(field, at);
  });
  return found;
}

/** True when the first row names a column. */
export const namesColumns = ([first]: Rows): boolean => first !== undefined && fieldsOf(first).size > 0;

interface RowRecord {
  text: string;
  get: (field: Field) => string;
}

/** Each row with its words. A column with another name goes below them, such as `Cost: 12`. */
function recordsOf(rows: Rows, named: boolean): RowRecord[] {
  const names = named ? (rows[0] as readonly string[]) : [];
  const fields = fieldsOf(names);
  const taken = new Set(fields.values());
  const others = (rows[0] ?? []).map((_, at) => at).filter((at) => !taken.has(at) && !PLACES.has(plain(names[at] ?? "")));
  const main = fields.get("text") ?? others.shift();
  return rows.slice(named ? 1 : 0).map((row) => {
    const more = others.flatMap((at) => (row[at] ? [names[at] ? `${names[at]}: ${row[at]}` : row[at]] : []));
    return { text: cutText([main === undefined ? "" : (row[main] ?? ""), ...more].filter(Boolean).join("\n")), get: (field) => row[fields.get(field) ?? -1] ?? "" };
  });
}

function colourOf(value: string): string {
  const name = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(name)) return name;
  return NOTE_COLOURS.find(([, label]) => label.toLowerCase() === name)?.[0] ?? "#ffe58a";
}

/** A day such as 2026-12-31, 2026/12/31, or 31.12.2026. Other ways to write one mean different days to different people. */
function dayOf(value: string): string {
  const text = value.trim().slice(0, 40);
  const [, year, month, day] = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ].*)?$/.exec(text) ?? [];
  const [, lastDay, lastMonth, lastYear] = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text) ?? [];
  const [y, m, d] = [year ?? lastYear, month ?? lastMonth, day ?? lastDay];
  if (!y || !m || !d) return "";
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const read = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(read.getTime()) && read.toISOString().startsWith(iso) ? iso : "";
}

const STATUS_WORDS: readonly [RegExp, Status][] = [
  [/^(?:done|closed|complete|completed|finished|resolved)$/, "done"],
  [/^(?:doing|in progress|started|active|wip)$/, "doing"],
  [/^(?:review|in review|testing|test|qa)$/, "review"],
  [/^(?:blocked|on hold|waiting)$/, "blocked"],
];
const statusOf = (value: string): Status => STATUS_WORDS.find(([words]) => words.test(plain(value)))?.[1] ?? "todo";

const listOf = (value: string): string[] => value.split(/[,;\n]/);

function cardOf({ text, get }: RowRecord, place: { x: number; y: number }, z: number): CardItem {
  const points = Number(get("points").replace(",", "."));
  return {
    id: `row${z}`, kind: "card", ...place, ...CARD, z, group: "", locked: false, by: "", layer: "", named: "",
    text, textColour: "#1f2328", fontSize: 14, fill: "#ffffff", status: statusOf(get("status")), person: visibleName(get("person").trim()), due: dayOf(get("due")), start: dayOf(get("start")),
    effort: points >= 0 && points <= MAX_EFFORT ? points : 0, tags: joinTags(listOf(get("tags"))), steps: joinSteps(stepsOf(get("steps"))),
  };
}

/** What the rows become, or why they can't. */
export function itemsFromRows(rows: Rows, kind: RowKind, named: boolean): { items: BoardItem[] } | { problem: string } {
  if (kind === "table") {
    const table = tableItem(rows);
    return table ? { items: [{ ...table, header: named }] } : { problem: "A table holds 100 rows, 20 columns, and 10,000 letters at most" };
  }
  const records = recordsOf(rows, named).filter(({ text }) => text);
  if (records.length === 0) return { problem: "No row holds any words" };
  if (records.length > MAX_ROW_ITEMS) return { problem: `One file gives ${MAX_ROW_ITEMS} objects at most, and this one has ${records.length} rows` };
  const size = kind === "notes" ? NOTE : CARD;
  const columns = Math.max(5, Math.ceil(Math.sqrt(records.length)));
  const placeOf = (at: number) => ({ x: (at % columns) * (size.w + GAP), y: Math.floor(at / columns) * (size.h + GAP) });
  return {
    items: records.map((record, z) =>
      kind === "tasks" ? cardOf(record, placeOf(z), z) : noteItem({ id: `row${z}`, ...placeOf(z), ...NOTE, text: record.text, colour: colourOf(record.get("colour")), z, tags: joinTags(listOf(record.get("tags"))), author: visibleName(record.get("author").trim()) }),
    ),
  };
}

const COLUMNS = ["Kind", "Text", "Colour", "Tags", "Author", "Status", "Person", "Start", "Due", "Points", "Steps", "Frame", "X", "Y"];

function wordsOf(item: BoardItem): string {
  if (item.kind === "table") return cellsOf(item.cells).map((row) => row.map(plainText).join("\t")).join("\n");
  if (item.kind === "image") return item.alt;
  if (item.kind === "web") return [item.title, item.url].filter(Boolean).join("\n");
  if (item.kind === "media") return item.name;
  if (item.kind === "ink" || item.kind === "stamp" || item.kind === "icon") return "";
  if (item.kind === "code") return item.text;
  return item.kind === "doc" ? plainDoc(item.text) : plainText(item.text);
}

/** One table gives its own cells. Otherwise each object with words gives a row, in reading order. */
export function rowsFromItems(items: readonly BoardItem[], all: readonly BoardItem[] = items): string[][] {
  const [only, more] = items;
  if (only?.kind === "table" && !more) return cellsOf(only.cells).map((row) => row.map(plainText));
  const frames = all.filter((item) => item.kind === "frame").sort((a, b) => a.w * a.h - b.w * b.h);
  const rows = [...items].sort((a, b) => a.y - b.y || a.x - b.x).flatMap((item) => {
    const text = wordsOf(item);
    // The words of a covered note stay secret.
    if (!text.trim() || text === HIDDEN_TEXT) return [];
    const note = item.kind === "note" ? item : undefined;
    const card = item.kind === "card" ? item : undefined;
    const colour = note && (NOTE_COLOURS.find(([value]) => value === note.colour)?.[1] ?? note.colour);
    const frame = frames.find((other) => other !== item && holds(other, item));
    return [[
      kindOf(item), text, colour ?? "", tagsOf(note?.tags ?? card?.tags ?? "").join(", "), note?.author ?? "", card ? STATUS_LOOK[card.status].label : "", card?.person ?? "", card?.start ?? "", card?.due ?? "",
      card?.effort ? String(card.effort) : "", card?.steps ?? "", frame && "text" in frame ? plainText(frame.text) : "", String(Math.round(item.x)), String(Math.round(item.y)),
    ]];
  });
  return [COLUMNS, ...rows];
}
