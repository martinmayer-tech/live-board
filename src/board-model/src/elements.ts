import { ID_PATTERN, POSITION_LIMIT } from "./address.ts";
import * as Y from "yjs";
import { isBends } from "./bends.ts";
import { isIconPath } from "./icon-path.ts";
import { isLanes } from "./lanes.ts";
import { CORNERS, MAX_LINK_ABOUT, MAX_LINK_TITLE, MAX_MEDIA_NAME, MAX_MEDIA_SECONDS, MEDIA_TYPES, isCrop, isLine, isWebAddress } from "./media.ts";
import { MAX_TABLE_TEXT, isCells, isShares } from "./table-text.ts";
import { MAX_EFFORT, MAX_STEPS_TEXT } from "./tasks.ts";
import { visibleName } from "./visible-text.ts";
import {
  BoardModelError, COLOUR_PATTERN, EXTRAS, MAX_CODE_TEXT, MAX_DOC_TEXT, MAX_TEXT_LENGTH, NOTES_ROOT, cutText, generateId, isAccounts, isNoteText, setTextOf, wellFormed,
} from "./notes.ts";

/** Every object on a board but a sticky note, in one Yjs root (ADR-0112). */
export const ELEMENTS_ROOT = "elements";
export const MAX_ELEMENT_SIZE = 20_000;
export const Z_LIMIT = 1e12;
export const SHAPES = [
  "rect", "round", "ellipse", "diamond", "triangle", "parallelogram", "hexagon", "cylinder", "document", "star", "arrow", "cloud",
  // Since ADR-0144, in the groups of the page: basic, flowchart, process, software, and network.
  "pentagon", "octagon", "plus", "chevron", "trapezoid", "rightTriangle", "arrowBoth", "speech", "heart", "tape",
  "process", "manualInput", "manualStep", "delay", "display", "storedData", "internalStorage", "offPage", "documents", "cutCorner", "paperTape", "junction", "joinOr",
  "eventMiddle", "eventEnd", "eventMessage", "eventTimer", "gatewayOnly", "gatewayAll", "gatewayAny", "noteCorner",
  "package", "component", "cube", "person",
  // Since ADR-0151. A line of two hyphens parts its text.
  "classBox",
  "server", "laptop", "phone", "monitor", "firewall", "router",
] as const;
export type ShapeName = (typeof SHAPES)[number];
export const ALIGNS = ["left", "center", "right"] as const;
/** Where a connector meets an object. With `auto`, it picks the side that looks at the other end. */
export const LINK_SIDES = ["auto", "top", "right", "bottom", "left"] as const;
export const ROUTES = ["elbow", "straight", "curved"] as const;
export const LINE_HEADS = ["none", "arrow", "triangle", "circle", "diamond", "bar", "many", "hollowTriangle", "hollowDiamond"] as const;
export type RouteName = (typeof ROUTES)[number];
export type LineHead = (typeof LINE_HEADS)[number];
/** The stamps at hand. A stamp may be any other emoji too (ADR-0144). */
export const STAMPS = ["👍", "👎", "❤️", "🎉", "⭐", "✅", "❌", "❓", "🔥", "💡", "🚀", "👀", "😂", "😮", "🙏", "⚠️"] as const;
/** One emoji, as the Unicode list of emoji writes it. */
export type Stamp = string;
const EMOJI = new RegExp("^\\p{RGI_Emoji}$", "v");
export const isEmoji = (value: unknown): value is Stamp => typeof value === "string" && value.length <= 40 && EMOJI.test(value);
/** The languages whose words a code block colours (ADR-0144). */
export const LANGUAGES = ["text", "javascript", "typescript", "python", "java", "csharp", "cpp", "go", "rust", "php", "ruby", "sql", "html", "css", "json", "yaml", "shell"] as const;
export type Language = (typeof LANGUAGES)[number];
export const MAX_CODE_LENGTH = MAX_CODE_TEXT;
/** Where a task stands (ADR-0136). */
export const STATUSES = ["todo", "doing", "review", "blocked", "done"] as const;
export type Status = (typeof STATUSES)[number];
export const MAX_INK_POINTS = 2000;
/** The hash of a picture, which `sync-server` keeps apart from the board document (ADR-0120). */
export const PICTURE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const MAX_ALT_LENGTH = 300;
export const MAX_SPEAKER_NOTES = 4000;
const MAX_STEP = 10_000;
const INK_PATTERN = /^\d{1,5},\d{1,5}(?: \d{1,5},\d{1,5})*$/;
/** The paint that draws nothing. */
export const NO_PAINT = "none";

/** What one stored field accepts. A field without a fallback must be valid, or the element does not exist. */
export interface Rule<T> {
  ok: (value: unknown) => boolean;
  fallback?: T;
  /** The longest live text. The map then holds a `Y.Text`, so two people can write in it at once. */
  live?: number;
}

const number = (min: number, max: number, fallback?: number): Rule<number> => ({
  ok: (value) => typeof value === "number" && value >= min && value <= max,
  ...(fallback === undefined ? {} : { fallback }),
});
const oneOf = <T extends string>(values: readonly T[], fallback: T): Rule<T> => ({
  ok: (value) => (values as readonly unknown[]).includes(value),
  fallback,
});
const flag: Rule<boolean> = { ok: (value) => typeof value === "boolean", fallback: false };
const colour = (fallback: string): Rule<string> => ({
  ok: (value) => typeof value === "string" && COLOUR_PATTERN.test(value),
  fallback,
});
const paint = (fallback: string): Rule<string> => ({
  ok: (value) => value === NO_PAINT || (typeof value === "string" && COLOUR_PATTERN.test(value)),
  fallback,
});
const reference: Rule<string> = {
  ok: (value) => value === "" || (typeof value === "string" && ID_PATTERN.test(value)),
  fallback: "",
};
/** The hash of a picture, or nothing. */
const cover: Rule<string> = { ok: (value) => value === "" || (typeof value === "string" && PICTURE_PATTERN.test(value)), fallback: "" };
const line = (most: number): Rule<string> => ({ ok: (value) => isLine(value, most), fallback: "" });
const liveText: Rule<string> = { ok: (value) => typeof value === "string" && value.length <= MAX_TEXT_LENGTH, fallback: "", live: MAX_TEXT_LENGTH };

/**
 * The fields that a note shares with every element. A note stores them only once they differ from the fallback.
 * `named` holds the people whom the text names (ADR-0148).
 */
export const ARRANGE = { z: number(-Z_LIMIT, Z_LIMIT, 0), group: reference, locked: flag, by: reference, layer: reference, named: { ok: isAccounts, fallback: "" } };

/** A day as 2026-12-31, or nothing. */
const day: Rule<string> = {
  ok: (value) => value === "" || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value),
  fallback: "",
};

const PLACE = number(-POSITION_LIMIT, POSITION_LIMIT);
const BOX = {
  x: PLACE,
  y: PLACE,
  w: number(1, MAX_ELEMENT_SIZE),
  h: number(1, MAX_ELEMENT_SIZE),
  ...ARRANGE,
};
const LABEL = {
  text: liveText,
  textColour: colour("#1f2328"),
  fontSize: number(6, 400, 16),
  align: oneOf(ALIGNS, "center"),
  bold: flag,
};

/** The schema. A new kind of object is one more row, and it then syncs, stores, resets, and undoes like the others. */
export const KINDS = {
  shape: {
    ...BOX,
    ...LABEL,
    shape: oneOf(SHAPES, "rect"),
    fill: paint("#ffffff"),
    stroke: paint("#1f2328"),
    strokeWidth: number(0, 40, 2),
    dashed: flag,
    // The id of the frame that a press opens while a prototype plays (ADR-0118).
    link: reference,
  },
  text: { ...BOX, ...LABEL, align: oneOf(ALIGNS, "left"), fontSize: number(6, 400, 24), link: reference },
  // The cells are one live text, with a tab between cells and a new line between rows (ADR-0136).
  table: {
    ...BOX,
    cells: { ok: isCells, fallback: "", live: MAX_TABLE_TEXT } as Rule<string>,
    // How wide each column is next to the others. Nothing means equal widths.
    columns: { ok: isShares, fallback: "" } as Rule<string>,
    header: { ok: (value) => typeof value === "boolean", fallback: true } as Rule<boolean>,
    textColour: colour("#1f2328"),
    fontSize: number(6, 400, 14),
    fill: paint("#ffffff"),
    stroke: paint("#c9c9c2"),
  },
  // A task (ADR-0136).
  card: {
    ...BOX,
    text: liveText,
    textColour: colour("#1f2328"),
    fontSize: number(6, 400, 14),
    fill: paint("#ffffff"),
    status: oneOf(STATUSES, "todo"),
    person: { ok: (value) => typeof value === "string" && visibleName(value) === value, fallback: "" } as Rule<string>,
    due: day,
    // What a plan needs beside the day (ADR-0150): the first day, the effort in points, tags as a note has them, and steps to tick.
    start: day,
    effort: number(0, MAX_EFFORT, 0),
    tags: EXTRAS.tags as Rule<string>,
    steps: { ok: (value) => typeof value === "string" && value.length <= MAX_STEPS_TEXT, fallback: "", live: MAX_STEPS_TEXT } as Rule<string>,
  },
  // A frame stores no list of its contents. It holds what lies inside it (ADR-0115).
  frame: {
    ...BOX,
    text: liveText,
    fill: paint("#ffffff"),
    // A frame is a slide as well: what the speaker says, whether it stays out, and its place from 1 (ADR-0146).
    notes: { ok: (value) => typeof value === "string" && value.length <= MAX_SPEAKER_NOTES, fallback: "" } as Rule<string>,
    skip: flag,
    // Its lanes (ADR-0151).
    lanes: { ok: isLanes, fallback: "" } as Rule<string>,
    laneWay: oneOf(["rows", "columns"], "rows"),
    laneSizes: { ok: isShares, fallback: "" } as Rule<string>,
    step: { ok: (value) => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_STEP, fallback: 0 } as Rule<number>,
  },
  ink: {
    ...BOX,
    points: { ok: (value) => typeof value === "string" && value.length <= MAX_INK_POINTS * 12 && INK_PATTERN.test(value) } as Rule<string>,
    stroke: colour("#1f2328"),
    strokeWidth: number(1, 100, 4),
    highlight: flag,
  },
  stamp: { ...BOX, stamp: { ok: isEmoji, fallback: "👍" } as Rule<Stamp> },
  // It holds its own lines on a grid of 24, so a page draws it without a list of icons (ADR-0144).
  icon: {
    ...BOX,
    path: { ok: isIconPath } as Rule<string>,
    name: { ok: (value) => typeof value === "string" && visibleName(value) === value, fallback: "" } as Rule<string>,
    stroke: colour("#1f2328"),
    link: reference,
  },
  code: {
    ...BOX,
    text: { ok: (value) => typeof value === "string" && value.length <= MAX_CODE_LENGTH, fallback: "", live: MAX_CODE_LENGTH } as Rule<string>,
    language: oneOf(LANGUAGES, "text"),
    dark: flag,
    fontSize: number(6, 400, 14),
  },
  // A page of Markdown, which opens in a wide view (ADR-0149).
  doc: {
    ...BOX,
    text: { ok: (value) => typeof value === "string" && value.length <= MAX_DOC_TEXT, fallback: "", live: MAX_DOC_TEXT } as Rule<string>,
    textColour: colour("#1f2328"),
    fontSize: number(6, 400, 14),
    fill: paint("#ffffff"),
  },
  image: {
    ...BOX,
    picture: { ok: (value) => typeof value === "string" && PICTURE_PATTERN.test(value) } as Rule<string>,
    // Says what the picture shows, for people who can't see it.
    alt: { ok: (value) => typeof value === "string" && value.length <= MAX_ALT_LENGTH, fallback: "" } as Rule<string>,
    // The part that shows, and the shape of it (ADR-0153).
    crop: { ok: isCrop, fallback: "" } as Rule<string>,
    corners: oneOf(CORNERS, "square"),
    link: reference,
  },
  // A card for a web page, with what the server found there (ADR-0153).
  web: {
    ...BOX,
    url: { ok: isWebAddress } as Rule<string>,
    title: line(MAX_LINK_TITLE),
    about: line(MAX_LINK_ABOUT),
    site: line(MAX_LINK_TITLE),
    cover,
  },
  // A video or a sound. `sync-server` keeps its bytes under `file`, apart from the board document (ADR-0153).
  media: {
    ...BOX,
    file: { ok: (value) => typeof value === "string" && PICTURE_PATTERN.test(value) } as Rule<string>,
    type: oneOf(MEDIA_TYPES, "video"),
    name: line(MAX_MEDIA_NAME),
    seconds: number(0, MAX_MEDIA_SECONDS, 0),
    cover,
  },
  // Each end holds the id of its object, and the place it rests at without one (ADR-0114).
  connector: {
    ...ARRANGE,
    ...LABEL,
    fontSize: number(6, 400, 14),
    from: reference,
    to: reference,
    fromSide: oneOf(LINK_SIDES, "auto"),
    toSide: oneOf(LINK_SIDES, "auto"),
    fromX: PLACE,
    fromY: PLACE,
    toX: PLACE,
    toY: PLACE,
    route: oneOf(ROUTES, "elbow"),
    // The places that it goes through, and whether it jumps over the lines that it crosses (ADR-0151).
    bends: { ok: isBends, fallback: "" } as Rule<string>,
    jumps: flag,
    startHead: oneOf(LINE_HEADS, "none"),
    endHead: oneOf(LINE_HEADS, "arrow"),
    stroke: colour("#1f2328"),
    strokeWidth: number(1, 40, 2),
    dashed: flag,
  },
} as const;

export type ElementKind = keyof typeof KINDS;
type ValueOf<R> = R extends Rule<infer T> ? T : never;
type FieldsOf<K extends ElementKind> = { -readonly [F in keyof (typeof KINDS)[K]]: ValueOf<(typeof KINDS)[K][F]> };
export type ElementOf<K extends ElementKind> = { id: string; kind: K } & FieldsOf<K>;
export type BoardElement = { [K in ElementKind]: ElementOf<K> }[ElementKind];
type RequiredField = "x" | "y" | "w" | "h" | "fromX" | "fromY" | "toX" | "toY" | "points" | "picture" | "path" | "url" | "file";
type NewOf<K extends ElementKind> = { kind: K; id?: string } & Pick<ElementOf<K>, RequiredField & keyof FieldsOf<K>> & Partial<FieldsOf<K>>;
export type NewElement = { [K in ElementKind]: NewOf<K> }[ElementKind];

/** The rules of a kind as plain entries, for code that handles every kind alike. */
export function rulesOf(kind: ElementKind): [string, Rule<unknown>][] {
  return Object.entries(KINDS[kind]);
}

export function isElementKind(value: unknown): value is ElementKind {
  return typeof value === "string" && Object.hasOwn(KINDS, value);
}

export function elementsRoot(doc: Y.Doc): Y.Map<Y.Map<unknown>> {
  return doc.getMap<Y.Map<unknown>>(ELEMENTS_ROOT);
}

function refuse(field: string): never {
  throw new BoardModelError(`${field} is not valid`);
}

/** Writes one new element, and returns its id. Unknown fields and bad values throw. */
export function createElement(doc: Y.Doc, input: NewElement): string {
  const { kind, id = generateId(), ...given } = input as { kind: unknown; id?: string } & Record<string, unknown>;
  if (!isElementKind(kind)) refuse("kind");
  if (!ID_PATTERN.test(id)) refuse("id");
  const rules = new Map(rulesOf(kind));
  for (const field of Object.keys(given)) if (!rules.has(field)) refuse(field);
  if (elementsRoot(doc).has(id) || doc.getMap(NOTES_ROOT).has(id)) throw new BoardModelError(`element already exists: ${id}`);
  const map = new Y.Map<unknown>();
  map.set("kind", kind);
  for (const [field, rule] of rules) {
    const value = given[field] ?? rule.fallback;
    if (!rule.ok(value)) refuse(field);
    if (rule.live) map.set(field, new Y.Text(wellFormed(value as string)));
    // A value that equals the fallback stays out, so boards stay small.
    else if (value !== rule.fallback) map.set(field, value);
  }
  doc.transact(() => elementsRoot(doc).set(id, map));
  return id;
}

/** The element in `map`, or undefined when a peer wrote something that no page can draw. */
export function readElement(id: string, map: unknown): BoardElement | undefined {
  if (!(map instanceof Y.Map) || !ID_PATTERN.test(id)) return undefined;
  const kind: unknown = map.get("kind");
  if (!isElementKind(kind)) return undefined;
  const element: Record<string, unknown> = { id, kind };
  for (const [field, rule] of rulesOf(kind)) {
    const stored: unknown = map.get(field);
    if (rule.live) element[field] = isNoteText(stored) ? cutText(stored.toJSON(), rule.live) : "";
    else if (rule.ok(stored)) element[field] = stored;
    else if (rule.fallback === undefined) return undefined;
    else element[field] = rule.fallback;
  }
  return element as unknown as BoardElement;
}

export function listElements(doc: Y.Doc): BoardElement[] {
  const elements: BoardElement[] = [];
  elementsRoot(doc).forEach((map, id) => {
    const element = readElement(id, map);
    if (element) elements.push(element);
  });
  return elements;
}

/** Writes the fields of `patch` that differ. Text merges with the edits of others. */
export function writeFields(doc: Y.Doc, map: Y.Map<unknown>, rules: ReadonlyMap<string, Rule<unknown>>, patch: Record<string, unknown>): boolean {
  const changes = Object.entries(patch).filter(([field, value]) => {
    const rule = rules.get(field);
    if (!rule?.ok(value)) refuse(field);
    return rule.live !== undefined || (map.get(field) ?? rule.fallback) !== value;
  });
  let wrote = false;
  doc.transact(() => {
    for (const [field, value] of changes) {
      const live = rules.get(field)?.live;
      if (live) wrote = setTextOf(doc, map, field, value as string, live) || wrote;
      else {
        map.set(field, value);
        wrote = true;
      }
    }
  });
  return wrote;
}
