import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  BoardModelError, addItem, clashes, closePoll, daysOf, effortFrom, fieldsOfKind, joinSteps, listItems, startPoll, stepsOf, taskLinks, taskTitle, updateItems,
  type Task,
} from "../src/index.ts";
import { readActivities } from "../src/activities.ts";
import { wordsOf } from "../src/digest.ts";
import { readElement } from "../src/elements.ts";

function board(...items: object[]) {
  const doc = new Y.Doc();
  for (const item of items) addItem(doc, { x: 0, y: 0, w: 240, h: 120, kind: "card", ...item } as never);
  const task = (id: string) => listItems(doc).find((item) => item.id === id) as Task;
  return { doc, task, items: () => listItems(doc) };
}

describe("0000166 REQ-001: what a task holds for a plan (ADR-0150)", () => {
  it("has a first day, an effort, tags, and steps, and nothing of them at first", () => {
    const { task } = board({ id: "a" }, { id: "b", start: "2026-12-30", due: "2026-12-31", effort: 2.5, tags: "web,urgent", steps: "- [x] call Ada\n- [ ] write" });
    expect(task("a")).toMatchObject({ start: "", effort: 0, tags: "", steps: "" });
    expect(task("b")).toMatchObject({ start: "2026-12-30", effort: 2.5, tags: "web,urgent", steps: "- [x] call Ada\n- [ ] write" });
    expect(fieldsOfKind("card")).toEqual(expect.arrayContaining(["start", "effort", "tags", "steps"]));
  });

  it("refuses what no task can hold", () => {
    for (const extra of [{ start: "2026-02-30" }, { effort: -1 }, { effort: 1001 }, { effort: "5" }, { tags: "a, b" }, { steps: "x".repeat(10_351) }, { steps: 5 }]) {
      expect(() => board({ id: "a", ...extra }), JSON.stringify(extra)).toThrow(BoardModelError);
    }
    expect(board({ id: "a", effort: 1000, steps: "x".repeat(10_350) }).task("a").effort).toBe(1000);
  });

  it("reads steps in each form, and leaves out blank ones", () => {
    expect(stepsOf("- [x] one\n* [X] two\n+ [ ] three\n\n  - four\nfive\n[x] six\n- [ ]\n- [x]word\n[link](a)")).toEqual([
      { text: "one", done: true }, { text: "two", done: true }, { text: "three", done: false }, { text: "four", done: false }, { text: "five", done: false }, { text: "six", done: true },
      { text: "[x]word", done: false }, { text: "[link](a)", done: false },
    ]);
    expect(stepsOf("")).toEqual([]);
  });

  it("stores steps on one line each, within the limits", () => {
    expect(joinSteps([{ text: " call \n Ada ", done: true }, { text: "  ", done: true }, { text: "write", done: false }])).toBe("- [x] call Ada\n- [ ] write");
    const many = joinSteps(Array.from({ length: 60 }, () => ({ text: "y".repeat(300), done: false })));
    expect([stepsOf(many).length, stepsOf(many)[0]?.text.length, many.length <= 10_350]).toEqual([50, 200, true]);
    expect(() => board({ id: "a", steps: many })).not.toThrow();
  });

  it("keeps the ticks of two people who tick at once", () => {
    const a = board({ id: "t", steps: "- [ ] one\n- [ ] two" });
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(a.doc));
    updateItems(a.doc, new Map([["t", { steps: "- [x] one\n- [ ] two" }]]));
    updateItems(other, new Map([["t", { steps: "- [ ] one\n- [x] two" }]]));
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(other));
    expect(a.task("t").steps).toBe("- [x] one\n- [x] two");
  });

  it("names a task by its first words, and lets a search find its tags and steps", () => {
    const { task } = board({ id: "a", text: "\n **Book** the room \nsoon", person: "Ada", tags: "web", steps: "- [x] call" }, { id: "b" });
    expect([taskTitle(task("a")), taskTitle(task("b"))]).toEqual(["Book the room", ""]);
    expect(wordsOf(task("a"))).toContain("Ada web call");
  });

  it("still reads a task of an older board", () => {
    const { doc } = board({ id: "a" });
    (doc.getMap("elements").get("a") as Y.Map<unknown>).delete("steps");
    expect(readElement("a", doc.getMap("elements").get("a"))).toMatchObject({ steps: "", effort: 0 });
  });
});

describe("0000166 REQ-001: what comes first (ADR-0150)", () => {
  const day = (start: string, due: string) => daysOf({ start, due });

  it("gives the days of a task in order", () => {
    expect([day("", ""), day("2026-01-02", ""), day("", "2026-01-03"), day("2026-01-02", "2026-01-05"), day("2026-01-05", "2026-01-02")]).toEqual([
      undefined, { from: "2026-01-02", to: "2026-01-02" }, { from: "2026-01-03", to: "2026-01-03" }, { from: "2026-01-02", to: "2026-01-05" }, { from: "2026-01-02", to: "2026-01-05" },
    ]);
  });

  it("reads the order from connectors with one arrow", () => {
    const line = (id: string, from: string, to: string, extra: object = {}) => ({ kind: "connector", id, from, to, fromX: 0, fromY: 0, toX: 0, toY: 0, x: undefined, y: undefined, w: undefined, h: undefined, ...extra });
    const links = (...lines: object[]) => {
      const { doc } = board({ id: "a" }, { id: "b" }, { kind: "shape", id: "s" });
      for (const each of lines) addItem(doc, JSON.parse(JSON.stringify(each)) as never);
      return taskLinks(listItems(doc)).map(({ line: id, before, after }) => `${id}:${before.id}>${after.id}`);
    };
    expect(links(line("l", "a", "b"))).toEqual(["l:a>b"]);
    expect(links(line("l", "a", "b", { startHead: "arrow", endHead: "none" }))).toEqual(["l:b>a"]);
    expect(links(line("l", "a", "b", { startHead: "arrow" }), line("m", "a", "b", { endHead: "none" }), line("n", "a", "s"), line("o", "s", "b"), line("p", "a", "a"), line("q", "a", ""))).toEqual([]);
  });

  it("finds a task that starts before the one that it waits for ends", () => {
    const { task } = board({ id: "a", start: "2026-01-01", due: "2026-01-03" }, { id: "b", start: "2026-01-03" }, { id: "c", due: "2026-01-04" }, { id: "d" });
    const clash = (before: string, after: string) => clashes({ before: task(before), after: task(after) });
    expect([clash("a", "b"), clash("a", "c"), clash("a", "d"), clash("d", "a")]).toEqual([true, false, false, false]);
  });
});

describe("0000166 REQ-001: an estimate together", () => {
  it("remembers the task of the poll, and drops a name that no task can have", () => {
    const { doc } = board();
    startPoll(doc, { kind: "one", question: "How much?", choices: ["1", "2"], item: "task1" });
    expect(readActivities(doc).poll).toMatchObject({ item: "task1", open: true });
    closePoll(doc);
    expect(readActivities(doc).poll).toMatchObject({ item: "task1", open: false });
    startPoll(doc, { kind: "one", question: "How much?", choices: ["1", "2"], item: "no/id" });
    expect(readActivities(doc).poll).not.toHaveProperty("item");
  });

  it("takes what most people chose, and the larger of two that lead", () => {
    expect(effortFrom([["1", 1], ["3", 2], ["5", 1], ["?", 4]])).toBe(3);
    expect(effortFrom([["5", 2], ["3", 2], ["8", 1]])).toBe(5);
    expect([effortFrom([["0,5", 1]]), effortFrom([["13", 1], ["2", 0]])]).toEqual([0.5, 13]);
    expect([effortFrom([["?", 3]]), effortFrom([["5", 0]]), effortFrom([["a 5", 1], ["5 b", 1], ["1000", 1]])]).toEqual([undefined, undefined, undefined]);
  });
});
