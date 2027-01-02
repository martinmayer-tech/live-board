import { daysOf, type ItemPatch } from "board-model";
import { dayText, type CardItem } from "./card-layout.ts";

/** How wide one day is, in pixels. */
export const SCALES = { day: 40, week: 16, month: 5 } as const;
export type Scale = keyof typeof SCALES;
/** The longest timeline, in days. */
export const MAX_DAYS = 1500;
const DAY = 86_400_000;

/** A day as a whole number, so that days add up. */
export const dayNumber = (day: string): number => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY);
const [FIRST, LAST] = [dayNumber("0001-01-01"), dayNumber("9999-12-31")];
export const dayAt = (number: number): string => new Date(Math.min(LAST, Math.max(FIRST, number)) * DAY).toISOString().slice(0, 10);

export interface TimeRange {
  from: number;
  /** The day after the last one. */
  to: number;
  /** The tasks with a day on this timeline, from the first day to the last. */
  shown: CardItem[];
  /** The tasks without a day, and those far from today. */
  rest: CardItem[];
}

const spread = (task: CardItem): { from: number; to: number } | undefined => {
  const days = daysOf(task);
  return days && { from: dayNumber(days.from), to: dayNumber(days.to) };
};

/** The days that a timeline shows: every task and today, with room around them. */
export function timeRange(tasks: readonly CardItem[], today: string): TimeRange {
  const now = dayNumber(today);
  const dated = tasks.flatMap((task) => {
    const days = spread(task);
    return days && days.from > now - MAX_DAYS / 2 && days.to < now + MAX_DAYS / 2 ? [{ task, ...days }] : [];
  }).sort((a, b) => a.from - b.from || a.to - b.to || a.task.y - b.task.y);
  const shown = new Set(dated.map(({ task }) => task));
  return {
    from: Math.min(now, ...dated.map(({ from }) => from)) - 7,
    to: Math.max(now, ...dated.map(({ to }) => to)) + 29,
    shown: [...shown],
    rest: tasks.filter((task) => !shown.has(task)),
  };
}

export interface Tick {
  at: number;
  days: number;
  text: string;
}

/** The months above a timeline, and the days or the Mondays under them. */
export function ticksOf({ from, to }: Pick<TimeRange, "from" | "to">, scale: Scale): { months: Tick[]; marks: Tick[] } {
  const months: Tick[] = [];
  const marks: Tick[] = [];
  for (let at = from; at < to; at++) {
    const date = new Date(at * DAY);
    const last = months.at(-1);
    if (!last || date.getUTCDate() === 1) months.push({ at, days: 1, text: new Intl.DateTimeFormat("en-GB", { month: scale === "month" ? "short" : "long", year: "numeric", timeZone: "UTC" }).format(date) });
    else last.days++;
    if (scale === "day" || (scale === "week" && date.getUTCDay() === 1)) marks.push({ at, days: scale === "day" ? 1 : 7, text: String(date.getUTCDate()) });
  }
  return { months, marks };
}

export type Grip = "move" | "start" | "end";

/** The days of a task after a move by whole days. An end never passes the other one. */
export function movedDays(task: CardItem, grip: Grip, by: number): ItemPatch {
  const days = spread(task);
  if (!days || by === 0) return {};
  if (grip === "start") return { start: dayAt(Math.min(days.from + by, days.to)), due: dayAt(days.to) };
  if (grip === "end") return { start: dayAt(days.from), due: dayAt(Math.max(days.to + by, days.from)) };
  const moved = (day: string) => day && dayAt(dayNumber(day) + by);
  return { start: moved(task.start), due: moved(task.due) };
}

/** The days of a bar for a screen reader, such as "2 January to 5 January". */
export function barText(task: CardItem, today: string): string {
  const days = daysOf(task);
  if (!days) return "No day";
  const [from, to] = [dayText(days.from, today, "long"), dayText(days.to, today, "long")];
  return from === to ? from : `${from} to ${to}`;
}
