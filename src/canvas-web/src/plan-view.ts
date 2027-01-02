import { STATUSES, daysOf, joinTags, stepsOf, tagsOf, taskTitle, type BoardItem, type ItemPatch } from "board-model";
import { HIDDEN_TEXT } from "./board-session.ts";
import { STATUS_LOOK, type CardItem } from "./card-layout.ts";
import { findItems } from "./find-items.ts";

export const PLAN_VIEWS = { lanes: "Lanes", table: "Table", time: "Timeline" } as const;
export type PlanView = keyof typeof PLAN_VIEWS;
export const GROUPS = { status: "Status", person: "Person", tag: "Tag" } as const;
export type GroupBy = keyof typeof GROUPS;
/** What the filters show. An empty field lets every task through, and `NONE` asks for the tasks without one. */
export interface PlanFilter {
  words: string;
  person: string;
  tag: string;
}
export const NONE = " ";

const LAST = "9999-99-99";
export const titleOf = (task: CardItem): string => taskTitle(task) || "Task without words";
const firstTag = (task: CardItem): string => tagsOf(task.tags)[0] ?? "";
const words = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true });
const inOrder = (a: CardItem, b: CardItem): number => words(daysOf(a)?.to ?? LAST, daysOf(b)?.to ?? LAST) || a.y - b.y || a.x - b.x;

/** The tasks of a board, without those that a person still writes in private. */
export const tasksOf = (items: readonly BoardItem[]): CardItem[] => items.filter((item): item is CardItem => item.kind === "card" && !(item.locked && item.text === HIDDEN_TEXT));

export function filterTasks(tasks: readonly CardItem[], { words: query, person, tag }: PlanFilter): CardItem[] {
  const found = query.trim() ? (findItems(tasks, query) as CardItem[]) : tasks;
  return found.filter((task) => {
    const tags = tagsOf(task.tags);
    return (!person || task.person === person.trim()) && (!tag || (tag === NONE ? tags.length === 0 : tags.includes(tag)));
  });
}

/** The names and the tags that the filters offer. */
export function choicesOf(tasks: readonly CardItem[]): { people: string[]; tags: string[] } {
  const sorted = (values: readonly string[]) => [...new Set(values.filter(Boolean))].sort(words);
  return { people: sorted(tasks.map((task) => task.person)), tags: sorted(tasks.flatMap((task) => tagsOf(task.tags))) };
}

export interface Lane {
  key: string;
  name: string;
  tasks: CardItem[];
  effort: number;
}

const groupOf = (task: CardItem, by: GroupBy): string => (by === "status" ? task.status : by === "person" ? task.person : firstTag(task));
const EMPTY_NAME = { status: "", person: "Nobody", tag: "No tag" };

/** The lanes of a plan, by day and then by place on the board. Every status has a lane, and a person or a tag only with a task. */
export function lanesOf(tasks: readonly CardItem[], by: GroupBy): Lane[] {
  const keys = by === "status" ? STATUSES : ["", ...[...new Set(tasks.map((task) => groupOf(task, by)).filter(Boolean))].sort(words)];
  return keys.map((key) => {
    const inside = tasks.filter((task) => groupOf(task, by) === key).sort(inOrder);
    const name = by === "status" ? STATUS_LOOK[key as CardItem["status"]].label : key || EMPTY_NAME[by];
    return { key, name, tasks: inside, effort: effortOf(inside) };
  });
}

export const effortOf = (tasks: readonly CardItem[]): number => Math.round(tasks.reduce((sum, task) => sum + task.effort, 0) * 100) / 100;

/** What a task takes on in another lane. A new tag replaces the one of the old lane. */
export function laneChange(task: CardItem, by: GroupBy, key: string): ItemPatch {
  if (by !== "tag") return { [by]: key };
  const rest = tagsOf(task.tags).slice(1);
  return { tags: key ? joinTags([key, ...rest]) : "" };
}

export const COLUMNS = { title: "Task", status: "Status", person: "Person", start: "First day", due: "Last day", effort: "Points", tags: "Tags", steps: "Steps" } as const;
export type Column = keyof typeof COLUMNS;

function shareDone(task: CardItem): number {
  const steps = stepsOf(task.steps);
  return steps.length ? steps.filter(({ done }) => done).length / steps.length : -1;
}

/** Sorts by one column. Tasks that lack a value come last both ways. */
export function sortTasks(tasks: readonly CardItem[], column: Column, down: boolean): CardItem[] {
  const turn = down ? -1 : 1;
  const text = (of: (task: CardItem) => string) => (a: CardItem, b: CardItem) => Number(of(a) === "") - Number(of(b) === "") || turn * words(of(a), of(b));
  const number = (of: (task: CardItem) => number, none: number) => (a: CardItem, b: CardItem) => Number(of(a) === none) - Number(of(b) === none) || turn * (of(a) - of(b));
  const order = {
    title: text(taskTitle),
    status: number((task) => STATUSES.indexOf(task.status), -1),
    person: text((task) => task.person),
    start: text((task) => task.start),
    due: text((task) => task.due),
    effort: number((task) => task.effort, 0),
    tags: text((task) => task.tags),
    steps: number(shareDone, -1),
  }[column];
  return [...tasks].sort((a, b) => order(a, b) || inOrder(a, b));
}

/** The table as rows of words, for a table on the board. */
export function planRows(tasks: readonly CardItem[]): string[][] {
  return [Object.values(COLUMNS), ...tasks.map((task) => [
    titleOf(task), STATUS_LOOK[task.status].label, task.person, task.start, task.due, task.effort ? String(task.effort) : "", tagsOf(task.tags).join(", "),
    stepsOf(task.steps).length ? `${stepsOf(task.steps).filter(({ done }) => done).length}/${stepsOf(task.steps).length}` : "",
  ])];
}
