import { STATUSES, stepsOf, tagsOf, type BoardItem, type ElementOf, type Status } from "board-model";
import { NOTE_PADDING } from "./board-input.ts";
import type { Point } from "./camera.ts";
import { holds, type Box } from "./geometry.ts";
import type { Measure } from "./item-text.ts";
import { CHIP_PADDING, FOOT_ROW, FOOT_SIZE, LOWEST_NOTE, packChips, shortened, type Chip } from "./note-foot.ts";

export type CardItem = ElementOf<"card">;
/** The coloured edge that shows the status from afar. */
export const CARD_EDGE = 5;

export const STATUS_LOOK: Readonly<Record<Status, { label: string; colour: string }>> = {
  todo: { label: "To do", colour: "#5b616b" },
  doing: { label: "Doing", colour: "#2f5bd3" },
  review: { label: "Review", colour: "#7209b7" },
  blocked: { label: "Blocked", colour: "#b42318" },
  done: { label: "Done", colour: "#1f7a4d" },
};
/** How much of the colour of the letters lies under the facts of a card. */
export const CHIP_ALPHA = 0.1;
export const LATE_COLOUR = "#b42318";

/** The day of this computer, as a card stores days. */
export function dayOf(date = new Date()): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** A day in words, with the year only when it isn't this one. */
export function dayText(day: string, today = dayOf(), month: "short" | "long" = "short"): string {
  const year = day.slice(0, 4) === today.slice(0, 4) ? {} : ({ year: "numeric" } as const);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month, timeZone: "UTC", ...year }).format(new Date(`${day}T00:00:00Z`));
}

export const isLate = (card: CardItem, today = dayOf()): boolean => card.due !== "" && card.due < today && card.status !== "done";

type Words = { text: string; x: number; y: number };
export interface CardFoot {
  /** The height that the text of the card can't use. */
  height: number;
  status: Box & { text: string; colour: string };
  due?: Words & { late: boolean };
  person?: Words;
  /** The effort, the steps, and the tags, in a row above (ADR-0150). */
  chips: Chip[];
}

export const effortText = (effort: number): string => `${effort} ${effort === 1 ? "point" : "points"}`;
/** How many steps are done, such as "2 of 5 steps". */
export function stepsText(steps: string): string {
  const all = stepsOf(steps);
  return all.length ? `${all.filter(({ done }) => done).length} of ${all.length} ${all.length === 1 ? "step" : "steps"}` : "";
}

/** The days of a task in words, such as "2 Jan – 5 Jan". */
export function spanText({ start, due }: Pick<CardItem, "start" | "due">, today = dayOf()): string {
  if (!start || start === due) return due && dayText(due, today);
  return due ? `${dayText(start, today)} – ${dayText(due, today)}` : `From ${dayText(start, today)}`;
}

/** Where the status, the day, and the person of a card go, from its corner. The board and the SVG file both use it. */
export function cardFoot(card: CardItem, measure: Measure, today = dayOf()): CardFoot {
  const { label, colour } = STATUS_LOOK[card.status];
  const left = CARD_EDGE + NOTE_PADDING;
  const right = card.w - NOTE_PADDING;
  const top = card.h - NOTE_PADDING / 2 - FOOT_ROW;
  const width = (text: string) => measure(text, FOOT_SIZE, false);
  const status = { text: label, colour, x: left, y: top, w: width(label) + 2 * CHIP_PADDING, h: FOOT_ROW - 2 };
  const facts = [card.effort > 0 ? effortText(card.effort) : "", stepsText(card.steps), ...tagsOf(card.tags)].filter(Boolean);
  const chips = facts.length && card.h >= LOWEST_NOTE ? packChips(facts, { x: left, y: top - FOOT_ROW, w: right - left }, measure) : [];
  const foot: CardFoot = { height: FOOT_ROW * (chips.length ? 2 : 1) + NOTE_PADDING / 2, status, chips };
  let x = left + status.w + 6;
  if (card.due || card.start) {
    // A narrow card keeps the day that counts.
    const text = [spanText(card, today), card.due && dayText(card.due, today)].find((words) => words && x + width(words) <= right);
    if (text) {
      foot.due = { text, x, y: top, late: isLate(card, today) };
      x += width(text) + 8;
    }
  }
  const person = card.person ? shortened(card.person, right - x, measure) : "";
  if (person.length > 1) foot.person = { text: person, x: right - width(person), y: top };
  return foot;
}

const NAMES = new Map<string, Status>([
  ...STATUSES.flatMap((status): [string, Status][] => [[status, status], [STATUS_LOOK[status].label.toLowerCase(), status]]),
  ["to-do", "todo"],
  ["in progress", "doing"],
]);

const middleOf = (box: Box): Box => ({ x: box.x + box.w / 2, y: box.y + box.h / 2, w: 0, h: 0 });
interface Column {
  status: Status;
  frame: ElementOf<"frame">;
}

/** The frames whose name is a status. */
function columnsOf(items: readonly BoardItem[]): Column[] {
  return items.flatMap((item) => {
    const status = item.kind === "frame" ? NAMES.get(item.text.trim().toLowerCase()) : undefined;
    return status && item.kind === "frame" ? [{ status, frame: item }] : [];
  });
}

/** The smallest column around a card. */
const columnOf = (items: readonly BoardItem[], card: Box): Column | undefined =>
  columnsOf(items).filter(({ frame }) => holds(frame, middleOf(card))).sort((a, b) => a.frame.w * a.frame.h - b.frame.w * b.frame.h)[0];

/** The status of the column that a card lies in: the smallest frame around it whose name is a status. */
export const columnStatus = (items: readonly BoardItem[], card: Box): Status | undefined => columnOf(items, card)?.status;

const COLUMN_GAP = 24;

/** Where a card of some size goes in a column: under the cards there, and never past the lower edge. */
function placeIn({ frame }: Column, items: readonly BoardItem[], size: { w: number; h: number }): Point {
  const there = items.filter((item) => item.kind === "card" && holds(frame, middleOf(item))) as CardItem[];
  const last = there.sort((a, b) => b.y + b.h - a.y - a.h)[0];
  const y = last ? last.y + last.h + COLUMN_GAP : frame.y + COLUMN_GAP;
  return { x: last?.x ?? frame.x + (frame.w - size.w) / 2, y: Math.max(frame.y, Math.min(y, frame.y + frame.h - size.h - COLUMN_GAP / 2)) };
}

/** Where a card of a column goes with a new status, or nothing when it may stay (ADR-0150). */
export function columnPlace(items: readonly BoardItem[], card: CardItem, status: Status): Point | undefined {
  const own = columnOf(items, card);
  if (!own || own.status === status) return undefined;
  const far = ({ frame }: Column) => Math.hypot(frame.x - own.frame.x, frame.y - own.frame.y);
  const [next] = columnsOf(items).filter((column) => column.status === status).sort((a, b) => far(a) - far(b));
  return next && placeIn(next, items.filter((item) => item.id !== card.id), card);
}

/** The place of a new card in the first column of a status, if the board has one. */
export function newPlace(items: readonly BoardItem[], status: Status, size: { w: number; h: number }): Point | undefined {
  const column = columnsOf(items).find((each) => each.status === status);
  return column && placeIn(column, items, size);
}
