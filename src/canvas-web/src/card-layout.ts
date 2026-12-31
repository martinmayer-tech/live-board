import { STATUSES, type BoardItem, type ElementOf, type Status } from "board-model";
import { NOTE_PADDING } from "./board-input.ts";
import { holds, type Box } from "./geometry.ts";
import type { Measure } from "./item-text.ts";
import { CHIP_PADDING, FOOT_ROW, FOOT_SIZE, shortened } from "./note-foot.ts";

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
}

/** Where the status, the day, and the person of a card go, from its corner. The board and the SVG file both use it. */
export function cardFoot(card: CardItem, measure: Measure, today = dayOf()): CardFoot {
  const { label, colour } = STATUS_LOOK[card.status];
  const left = CARD_EDGE + NOTE_PADDING;
  const right = card.w - NOTE_PADDING;
  const top = card.h - NOTE_PADDING / 2 - FOOT_ROW;
  const width = (text: string) => measure(text, FOOT_SIZE, false);
  const status = { text: label, colour, x: left, y: top, w: width(label) + 2 * CHIP_PADDING, h: FOOT_ROW - 2 };
  const foot: CardFoot = { height: FOOT_ROW + NOTE_PADDING / 2, status };
  let x = left + status.w + 6;
  if (card.due) {
    const text = dayText(card.due, today);
    if (x + width(text) <= right) {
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

/** The status of the column that a card lies in: the smallest frame around it whose name is a status. */
export function columnStatus(items: readonly BoardItem[], card: Box): Status | undefined {
  const middle = { x: card.x + card.w / 2, y: card.y + card.h / 2, w: 0, h: 0 };
  const columns = items.flatMap((item) => {
    const status = item.kind === "frame" && holds(item, middle) ? NAMES.get(item.text.trim().toLowerCase()) : undefined;
    return status ? [{ status, size: item.w * item.h }] : [];
  });
  return columns.sort((a, b) => a.size - b.size)[0]?.status;
}
