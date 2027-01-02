import { addItem, authorMark, taskLinks, type BoardItem, type ItemPatch } from "board-model";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { BoardSession, EFFORTS, HIDDEN_TEXT, type Awareness } from "./board-session.ts";
import { cardFoot, columnPlace, effortText, newPlace, spanText, stepsText, type CardItem } from "./card-layout.ts";
import { describeSelection } from "./describe-items.ts";
import { createHarness } from "./editor-harness.ts";
import { findItems } from "./find-items.ts";
import { itemSvg } from "./item-svg.ts";
import { MAX_DAYS, barText, dayAt, dayNumber, movedDays, ticksOf, timeRange } from "./plan-time.ts";
import { NONE, choicesOf, effortOf, filterTasks, laneChange, lanesOf, planRows, sortTasks, tasksOf, titleOf, type Column } from "./plan-view.ts";

const measure = (text: string, size: number) => text.length * size * 0.5;
const TODAY = "2026-06-15";
const SIZE = { w: 240, h: 120 };

function setup(...items: object[]) {
  const harness = createHarness();
  for (const item of items) addItem(harness.doc, { x: 0, y: 0, ...SIZE, kind: "card", ...item } as never);
  const card = (id: string) => harness.item(id) as CardItem;
  const cards = () => harness.items().filter((item): item is CardItem => item.kind === "card");
  return { ...harness, card, cards };
}
const awareness = { clientID: 1, getStates: () => new Map(), on: () => {}, off: () => {} } as unknown as Awareness;
const ids = (tasks: readonly BoardItem[]) => tasks.map((task) => task.id).join("");

describe("0000166 REQ-001: a task shows its plan (ADR-0150)", () => {
  const one = (extra: object) => setup({ id: "c", text: "Ship", ...extra }).card("c");

  it("writes its days, effort, and steps in words", () => {
    const span = (start: string, due: string) => spanText({ start, due }, TODAY);
    expect([span("", ""), span("", "2026-01-05"), span("2026-01-05", "2026-01-05"), span("2026-01-02", ""), span("2026-01-02", "2027-01-05")]).toEqual(["", "5 Jan", "5 Jan", "From 2 Jan", "2 Jan – 5 Jan 2027"]);
    expect([effortText(1), effortText(0.5)]).toEqual(["1 point", "0.5 points"]);
    expect([stepsText(""), stepsText("- [x] a"), stepsText("- [x] a\n- [ ] b")]).toEqual(["", "1 of 1 step", "1 of 2 steps"]);
  });

  it("has a second row at its foot, when it holds something for it and has the room", () => {
    const foot = (extra: object) => cardFoot(one(extra), measure, TODAY);
    expect(foot({ effort: 3, steps: "- [x] a", tags: "web" })).toMatchObject({ height: 36, chips: [{ text: "3 points", x: 13, y: 84, w: 50, h: 14 }, { text: "1 of 1 step" }, { text: "web" }] });
    expect(foot({ tags: "web,a long tag with words,more words here" }).chips.map(({ text }) => text)).toEqual(["web", "a long tag with words", "+1"]);
    expect([foot({}).chips, foot({}).height, foot({ effort: 3, h: 60 }).chips]).toEqual([[], 20, []]);
  });

  it("shows both days where they fit, and else the last one", () => {
    const due = (extra: object) => cardFoot(one({ start: "2026-06-01", due: "2026-06-10", ...extra }), measure, TODAY).due;
    expect([due({})?.text, due({ w: 100 })?.text, due({ w: 60 }), due({ due: "" })?.text, due({})?.late]).toEqual(["1 Jun – 10 Jun", "10 Jun", undefined, "From 1 Jun", true]);
  });

  it("looks the same in a file, and answers a search and a screen reader", () => {
    const card = one({ effort: 3, steps: "- [x] call Ada", tags: "web", start: "2026-12-30" });
    expect(itemSvg(card, measure).map((node) => node.text).filter(Boolean)).toEqual(expect.arrayContaining(["3 points", "1 of 1 step", "web"]));
    expect(itemSvg(card, measure).filter((node) => node.attrs["fillOpacity"] === 0.1)).toHaveLength(3);
    expect(["web", "call ada"].map((words) => findItems([card], words).length)).toEqual([1, 1]);
    expect(describeSelection([card], [])).toMatch(/^Task: Ship\. To do\. Starts 30 December.*\. 3 points\. 1 of 1 step\. Tags: web$/);
  });

  it("takes tags as a note does, and lets others wait for it", () => {
    const h = setup({ id: "a" }, { id: "b" }, { id: "c", locked: true });
    h.editor.select(["a", "b", "c"]);
    h.editor.tag("web", true);
    expect([h.card("a").tags, h.card("b").tags, h.card("c").tags]).toEqual(["web", "web", ""]);
    h.editor.select(["a", "b"]);
    h.editor.waitFor("a");
    h.editor.waitFor("a");
    const links = () => taskLinks(h.items()).map(({ before, after }) => `${before.id}${after.id}`);
    expect(links()).toEqual(["ab"]);
    h.editor.dropLink(taskLinks(h.items())[0]?.line ?? "");
    expect(links()).toEqual([]);
    h.editor.undo();
    expect(links()).toEqual(["ab"]);
  });

  it("covers the plan of a task that a person writes in private", () => {
    const session = new BoardSession(new Y.Doc(), awareness, "me");
    session.setPrivate(true);
    const item = one({ text: "secret", tags: "web", steps: "a", effort: 3, start: TODAY, by: authorMark(session.state.get().round, "someone else") });
    expect(session.mask(item)).toMatchObject({ text: HIDDEN_TEXT, tags: "", steps: "", effort: 0, start: "", locked: true });
    expect(tasksOf([item, { ...item, text: HIDDEN_TEXT, locked: true }, { ...item, locked: true }])).toHaveLength(2);
  });

  it("asks for an effort, unless a poll runs or the person only reads", () => {
    const session = new BoardSession(new Y.Doc(), awareness, "me");
    expect(session.askEffort("task", "Ship ".repeat(60))).toBe(true);
    expect(session.state.get().poll).toMatchObject({ item: "task", choices: EFFORTS, open: true });
    expect(session.state.get().poll?.question).toMatch(/^How many points\? Ship/);
    expect(session.askEffort("task", "Ship")).toBe(false);
    session.endPoll();
    session.setReadOnly(true);
    expect(session.askEffort("task", "Ship")).toBe(false);
  });
});

describe("0000166 REQ-002: a plan moves the cards of a kanban board", () => {
  const column = (id: string, x: number, text: string) => ({ kind: "frame", id, x, y: 0, w: 300, h: 600, text });
  const board = () => setup(column("t", 0, "To do"), column("d", 400, "Doing"), column("e", 2000, "Doing"), { id: "a", x: 30, y: 24 }, { id: "b", x: 30, y: 170 }, { id: "f", x: 430, y: 24, status: "doing" }, { id: "z", x: 0, y: 900 });

  it("puts a card under those of its new column", () => {
    const h = board();
    h.editor.changeTasks(new Map([["a", { status: "doing" }], ["b", { status: "doing" }], ["z", { status: "doing" }]]));
    expect(["a", "b", "z"].map((id) => [h.card(id).x, h.card(id).y, h.card(id).status])).toEqual([[430, 168, "doing"], [430, 312, "doing"], [0, 900, "doing"]]);
    h.editor.undo();
    expect([h.card("a").x, h.card("a").status]).toEqual([30, "todo"]);
  });

  it("leaves a card in place without such a column, and never puts one past the edge", () => {
    const h = board();
    expect([columnPlace(h.items(), h.card("a"), "done"), columnPlace(h.items(), h.card("a"), "todo"), columnPlace(h.items(), h.card("z"), "doing")]).toEqual([undefined, undefined, undefined]);
    expect(newPlace(h.items(), "todo", SIZE)).toEqual({ x: 30, y: 314 });
    expect(newPlace(h.items(), "blocked", SIZE)).toBeUndefined();
    const full = setup(column("t", 0, "To do"), { id: "a", x: 30, y: 460 });
    expect(newPlace(full.items(), "todo", SIZE)).toEqual({ x: 30, y: 468 });
    expect(newPlace(setup(column("t", 0, "To do")).items(), "todo", SIZE)).toEqual({ x: 30, y: 24 });
  });

  it("adds a task to its column, under its lane, or in the middle of the view", () => {
    const h = board();
    h.editor.addTask("New", { status: "todo", person: "Ada" });
    expect(h.cards().find(({ text }) => text === "New")).toMatchObject({ x: 30, y: 314, person: "Ada", status: "todo" });
    const free = setup({ id: "a" }, { id: "b", x: 500, y: 100 });
    free.editor.addTask("One", { status: "done" }, ["a"]);
    free.editor.addTask("Two", { status: "done" });
    expect(["One", "Two"].map((text) => free.cards().find((card) => card.text === text)).map((card) => [card?.x, card?.y])).toEqual([[0, 144], [0, 288]]);
    const empty = setup();
    empty.editor.addTask("First", {});
    expect(empty.cards()).toHaveLength(1);
    expect(empty.selected()).toEqual([empty.cards()[0]?.id]);
  });

  it("changes nothing for a viewer, a locked task, or an empty change", () => {
    const h = setup({ id: "a", locked: true }, { id: "b" }, { id: "n", kind: "note", colour: "#ffe58a" });
    h.editor.changeTasks(new Map([["a", { effort: 3 }], ["b", {}], ["n", { effort: 3 }], ["gone", { effort: 3 }]]));
    expect(["a", "b"].map((id) => h.card(id).effort)).toEqual([0, 0]);
    expect(h.item("n")).not.toHaveProperty("effort");
    h.editor.setReadOnly(true);
    h.editor.changeTasks(new Map([["b", { effort: 3 }]]));
    expect(h.card("b").effort).toBe(0);
  });

  it("opens over the board and gives the board its keys back", () => {
    const h = setup({ id: "a" });
    const focus = vi.spyOn(h.editor, "focus");
    h.editor.showPlan("lanes");
    expect([h.editor.state.get().plan, focus.mock.calls.length]).toEqual(["lanes", 0]);
    h.editor.showPlan(null);
    expect([h.editor.state.get().plan, focus.mock.calls.length, h.editor.estimate(h.card("a"))]).toEqual([null, 1, false]);
  });
});

describe("0000166 REQ-002: lanes, rows, and filters", () => {
  const tasks = () => setup(
    { id: "a", text: "Draw **map**", person: "Ada", tags: "web,urgent", effort: 2, due: "2026-06-20", steps: "- [x] x\n- [ ] y" },
    { id: "b", text: "Build", person: "Bo", tags: "urgent", effort: 0.1, start: "2026-06-10", status: "doing", y: 300 },
    { id: "c", text: "", y: 200 },
    { id: "d", text: "Café 10", person: "Ada", due: "2026-06-18", status: "done", y: 100, effort: 0.2, steps: "- [x] x" },
  ).cards();

  it("filters by words, person, and tag", () => {
    const shown = (filter: object) => ids(filterTasks(tasks(), { words: "", person: "", tag: "", ...filter }));
    expect([shown({}), shown({ words: " cafe" }), shown({ person: "Ada" }), shown({ person: NONE }), shown({ tag: "urgent" }), shown({ tag: NONE }), shown({ person: "Ada", tag: "web", words: "map" }), shown({ words: "zzz" })]).toEqual(["abcd", "d", "ad", "c", "ab", "cd", "a", ""]);
    expect(choicesOf(tasks())).toEqual({ people: ["Ada", "Bo"], tags: ["urgent", "web"] });
  });

  it("makes lanes by status, person, and tag, each by day and then by place", () => {
    const lanes = (by: "status" | "person" | "tag") => lanesOf(tasks(), by).map(({ name, tasks: inside }) => `${name}:${ids(inside)}`);
    expect(lanes("status")).toEqual(["To do:ac", "Doing:b", "Review:", "Blocked:", "Done:d"]);
    expect(lanes("person")).toEqual(["Nobody:c", "Ada:da", "Bo:b"]);
    expect(lanes("tag")).toEqual(["No tag:dc", "urgent:b", "web:a"]);
    expect([effortOf(tasks()), lanesOf(tasks(), "person")[1]?.effort]).toEqual([2.3, 2.2]);
  });

  it("gives a task the value of its new lane", () => {
    const [a] = tasks() as [CardItem];
    expect([laneChange(a, "status", "done"), laneChange(a, "person", ""), laneChange(a, "tag", "app"), laneChange(a, "tag", "urgent"), laneChange(a, "tag", "")]).toEqual([{ status: "done" }, { person: "" }, { tags: "app,urgent" }, { tags: "urgent" }, { tags: "" }]);
  });

  it("sorts by each column, with empty cells last both ways", () => {
    const sorted = (column: Column) => [false, true].map((down) => ids(sortTasks(tasks(), column, down)));
    expect(sorted("title")).toEqual(["bdac", "adbc"]);
    expect(sorted("status")).toEqual(["acbd", "dbac"]);
    expect(sorted("person")).toEqual(["dabc", "bdac"]);
    expect(sorted("due")).toEqual(["dabc", "adbc"]);
    expect(sorted("start")).toEqual(["bdac", "bdac"]);
    expect(sorted("effort")).toEqual(["bdac", "adbc"]);
    expect(sorted("tags")).toEqual(["badc", "abdc"]);
    expect(sorted("steps")).toEqual(["adbc", "dabc"]);
  });

  it("writes the table as words, and names a task without them", () => {
    expect(planRows(tasks().slice(0, 1))).toEqual([["Task", "Status", "Person", "First day", "Last day", "Points", "Tags", "Steps"], ["Draw map", "To do", "Ada", "", "2026-06-20", "2", "web, urgent", "1/2"]]);
    expect(planRows(tasks().slice(2, 3))[1]).toEqual(["Task without words", "To do", "", "", "", "", "", ""]);
    expect(titleOf(tasks()[0] as CardItem)).toBe("Draw map");
  });
});

describe("0000166 REQ-003: days on a timeline", () => {
  const task = (start: string, due: string, id = "a") => setup({ id, start, due }).card(id);

  it("counts days over a change of the clock and a leap year", () => {
    expect([dayNumber("1970-01-02"), dayNumber("2028-03-01") - dayNumber("2028-02-28"), dayAt(dayNumber("2026-10-25") + 1), dayAt(1e9), dayAt(-1e9)]).toEqual([1, 2, "2026-10-26", "9999-12-31", "0001-01-01"]);
  });

  it("shows every task with a day near today, in order, and lists the rest", () => {
    const all = setup({ id: "a", start: "2026-06-20", due: "2026-06-22" }, { id: "b", due: "2026-06-01" }, { id: "c" }, { id: "d", due: "2036-06-01" }, { id: "e", start: "2026-06-20", due: "2026-06-21" }).cards();
    const range = timeRange(all, TODAY);
    expect([ids(range.shown), ids(range.rest), dayAt(range.from), dayAt(range.to)]).toEqual(["bea", "cd", "2026-05-25", "2026-07-21"]);
    const bare = timeRange([], TODAY);
    expect([dayAt(bare.from), dayAt(bare.to)]).toEqual(["2026-06-08", "2026-07-14"]);
    const far = (days: number) => ids(timeRange([task("", dayAt(dayNumber(TODAY) + days))], TODAY).shown);
    expect([far(MAX_DAYS / 2 - 1), far(MAX_DAYS / 2), far(1 - MAX_DAYS / 2), far(-MAX_DAYS / 2)]).toEqual(["a", "", "a", ""]);
  });

  it("marks months, and days or Mondays", () => {
    const range = { from: dayNumber("2026-06-25"), to: dayNumber("2026-07-08") };
    expect(ticksOf(range, "day").months.map(({ days, text }) => [days, text])).toEqual([[6, "June 2026"], [7, "July 2026"]]);
    expect(ticksOf(range, "day").marks.map(({ text }) => text).join(" ")).toBe("25 26 27 28 29 30 1 2 3 4 5 6 7");
    expect(ticksOf(range, "week").marks).toEqual([{ at: dayNumber("2026-06-29"), days: 7, text: "29" }, { at: dayNumber("2026-07-06"), days: 7, text: "6" }]);
    expect([ticksOf(range, "month").marks, ticksOf(range, "month").months[0]?.text]).toEqual([[], "Jun 2026"]);
  });

  it("moves a bar or one of its ends, and never turns it round", () => {
    const bar = task("2026-06-10", "2026-06-12");
    const moved = (grip: "move" | "start" | "end", by: number, of = bar): ItemPatch => movedDays(of, grip, by);
    expect([moved("move", 3), moved("start", -2), moved("start", 9), moved("end", 1), moved("end", -9), moved("move", 0)]).toEqual([
      { start: "2026-06-13", due: "2026-06-15" }, { start: "2026-06-08", due: "2026-06-12" }, { start: "2026-06-12", due: "2026-06-12" }, { start: "2026-06-10", due: "2026-06-13" }, { start: "2026-06-10", due: "2026-06-10" }, {},
    ]);
    expect([moved("move", 1, task("", "2026-06-12")), moved("end", 1, task("2026-06-12", "")), moved("move", 1, task("", ""))]).toEqual([{ start: "", due: "2026-06-13" }, { start: "2026-06-12", due: "2026-06-13" }, {}]);
  });

  it("tells a screen reader the days of a bar", () => {
    expect([barText(task("2026-06-10", "2026-06-12"), TODAY), barText(task("", "2026-06-12"), TODAY), barText(task("", ""), TODAY)]).toEqual(["10 June to 12 June", "12 June", "No day"]);
  });
});
