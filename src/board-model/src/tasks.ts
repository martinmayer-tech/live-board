import type { ElementOf } from "./elements.ts";
import type { BoardItem } from "./items.ts";
import { plainText } from "./rich-text.ts";
import { visibleText } from "./visible-text.ts";

export type Task = ElementOf<"card">;
export const MAX_STEPS = 50;
export const MAX_STEP_LENGTH = 200;
/** The longest list of steps, with the signs in front of each. */
export const MAX_STEPS_TEXT = MAX_STEPS * (MAX_STEP_LENGTH + 7);
/** The largest effort of one task, in points. */
export const MAX_EFFORT = 1000;

export interface Step {
  text: string;
  done: boolean;
}

const STEP = /^(?:[-*+]\s+)?(?:\[([ xX])\](?=\s|$))?(.*)$/;

/** The steps of a task, which a live text holds as Markdown tasks, one on each line (ADR-0150). */
export function stepsOf(steps: string): Step[] {
  const found: Step[] = [];
  for (const line of steps.split("\n")) {
    const [, mark = " ", words = ""] = STEP.exec(line.trim()) ?? [];
    const text = visibleText(words.trim(), MAX_STEP_LENGTH).trim();
    if (text && found.length < MAX_STEPS) found.push({ text, done: mark !== " " });
  }
  return found;
}

/** Steps as a task stores them. It drops blank ones, and what is past the limits. */
export const joinSteps = (steps: readonly Step[]): string =>
  stepsOf(steps.map(({ text, done }) => `- [${done ? "x" : " "}] ${text.replace(/\s+/g, " ").trim()}`).join("\n")).map(({ text, done }) => `- [${done ? "x" : " "}] ${text}`).join("\n");

/** The first line of a task, without marks. */
export const taskTitle = ({ text }: Pick<Task, "text">): string => plainText(text).split("\n").map((line) => line.trim()).find(Boolean) ?? "";

/** The first and the last day of a task, or nothing for a task without a day. */
export function daysOf({ start, due }: Pick<Task, "start" | "due">): { from: string; to: string } | undefined {
  if (!start && !due) return undefined;
  const [from, to] = [start || due, due || start];
  return from <= to ? { from, to } : { from: to, to: from };
}

/** A connector that says which task comes first. */
export interface TaskLink {
  line: string;
  before: Task;
  after: Task;
}

/** The order of the tasks. An arrow points at the task that waits, and a line without one arrow says nothing. */
export function taskLinks(items: readonly BoardItem[]): TaskLink[] {
  const tasks = new Map(items.flatMap((item) => (item.kind === "card" ? [[item.id, item] as const] : [])));
  return items.flatMap((item) => {
    if (item.kind !== "connector") return [];
    const [start, end] = [item.startHead !== "none", item.endHead !== "none"];
    const [from, to] = [tasks.get(item.from), tasks.get(item.to)];
    if (start === end || !from || !to || from === to) return [];
    return [{ line: item.id, before: end ? from : to, after: end ? to : from }];
  });
}

/** True when a task starts before the task that it waits for ends. */
export function clashes({ before, after }: Pick<TaskLink, "before" | "after">): boolean {
  const [first, next] = [daysOf(before), daysOf(after)];
  return first !== undefined && next !== undefined && next.from <= first.to;
}
