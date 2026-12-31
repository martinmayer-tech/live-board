import { addItem, authorMark, type ElementOf, type NewItem } from "board-model";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { BoardSession, HIDDEN_TEXT, canVoteOn, type Awareness } from "./board-session.ts";
import { cardFoot, columnStatus, dayOf, dayText, isLate, type CardItem } from "./card-layout.ts";
import { describeSelection } from "./describe-items.ts";
import { createHarness, type FakeField } from "./editor-harness.ts";
import { findItems } from "./find-items.ts";
import { itemSvg } from "./item-svg.ts";
import { withStamps } from "./item-shape.ts";
import { allTemplates, templateItems } from "./templates.ts";

const measure = (text: string, size: number) => text.length * size * 0.5;
const TODAY = "2026-06-15";

function setup(...items: NewItem[]) {
  const harness = createHarness();
  for (const item of items) addItem(harness.doc, item);
  const card = (id = "c") => harness.item(id) as CardItem;
  return { ...harness, card, field: () => harness.textarea() as FakeField };
}
const TASK = { kind: "card", id: "c", x: 0, y: 0, w: 240, h: 120, text: "Book the room" } as const;
const one = (extra: object = {}): CardItem => setup({ ...TASK, ...extra }).card();

describe("req-002-cards: how a task looks (ADR-0136)", () => {
  it("AC-1: writes days in words, with another year in full", () => {
    expect(dayOf(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect([dayText("2026-12-01", TODAY), dayText("2027-01-31", TODAY), dayText("2026-12-01", TODAY, "long")]).toEqual(["1 Dec", "31 Jan 2027", "1 December"]);
  });

  it("AC-1: a task is late after its day, until it is done", () => {
    const late = (due: string, status = "todo") => isLate(one({ due, status }), TODAY);
    expect([late("2026-06-14"), late("2026-06-15"), late(""), late("2026-06-14", "done")]).toEqual([true, false, false, false]);
  });

  it("AC-1: the foot holds the status, the day, and the person, as far as they fit", () => {
    const foot = cardFoot(one({ status: "doing", due: "2026-06-01", person: "Ada Lovelace" }), measure, TODAY);
    expect(foot).toMatchObject({ height: 20, status: { text: "Doing", colour: "#2f5bd3", x: 13, y: 100, w: 35 }, due: { text: "1 Jun", late: true, x: 54 }, person: { text: "Ada Lovelace", x: 172 } });
    const bare = cardFoot(one(), measure, TODAY);
    expect([bare.due, bare.person, bare.status.text]).toEqual([undefined, undefined, "To do"]);
    const narrow = cardFoot(one({ w: 90, due: "2026-06-01", person: "Ada Lovelace" }), measure, TODAY);
    expect([narrow.due?.text, narrow.person]).toEqual(["1 Jun", undefined]);
    expect(cardFoot(one({ w: 70, due: "2026-06-01" }), measure, TODAY).due).toBeUndefined();
    expect(cardFoot(one({ w: 110, person: "Ada Lovelace" }), measure, TODAY).person?.text).toMatch(/^Ada.*…$/);
  });

  it("AC-1: an SVG file shows the same, and leaves out words below the foot", () => {
    const nodes = itemSvg(one({ text: "one\ntwo\nthree\nfour\nfive\nsix\nseven", person: "Ada", due: "2020-01-01" }), measure);
    const texts = nodes.filter((node) => node.tag === "text");
    expect(texts[0]?.children?.map((line) => line.text)).toEqual(["one", "two", "three", "four", "five"]);
    expect(texts.slice(1).map((node) => [node.text, node.attrs["fill"]])).toEqual([["To do", "#ffffff"], ["1 Jan 2020", "#b42318"], ["Ada", "#1f2328"]]);
    expect(itemSvg(one({ text: "", fill: "none" }), measure).map((node) => node.tag)).toEqual(["rect", "rect", "rect", "text"]);
  });

  it("AC-1: the search, a screen reader, a vote, and a stamp know a task", () => {
    const card = one({ status: "blocked", person: "Ada", due: "2020-01-01" });
    expect(["room", "ada", "blocked"].map((words) => findItems([card], words).length)).toEqual([1, 1, 1]);
    expect(describeSelection([card], [card])).toBe("Task: Book the room. Blocked. For Ada. Due 1 January 2020, late");
    expect(describeSelection([one()], [])).toBe("Task: Book the room. To do");
    expect([canVoteOn(card), canVoteOn(one({ text: " " }))]).toEqual([true, false]);
    const { items } = setup(TASK, { kind: "stamp", id: "s", x: 10, y: 10, w: 40, h: 40, stamp: "👍" });
    expect(withStamps(items(), items().filter((item) => item.id === "c")).map((item) => item.id)).toEqual(["c", "s"]);
  });

  it("AC-1: private writing covers what a task and a table say", () => {
    const doc = new Y.Doc();
    const awareness = { clientID: 1, getStates: () => new Map(), on: () => {}, off: () => {} } as unknown as Awareness;
    const session = new BoardSession(doc, awareness, "me");
    session.setPrivate(true);
    const by = authorMark(session.state.get().round, "someone else");
    const { items } = setup({ ...TASK, person: "Ada", due: "2026-01-01", status: "done", by }, { kind: "table", id: "t", x: 0, y: 0, w: 90, h: 90, cells: "a\tb\nc\td", by });
    const [card, table] = items().map((item) => session.mask(item));
    session.destroy();
    expect(card).toMatchObject({ text: HIDDEN_TEXT, person: "", due: "", status: "todo", locked: true });
    expect(table).toMatchObject({ cells: "\t\n\t", locked: true });
  });
});

describe("req-002-cards: a person moves a task", () => {
  const COLUMNS: NewItem[] = [
    { kind: "frame", id: "all", x: 0, y: 0, w: 1000, h: 1000, text: "Done" },
    { kind: "frame", id: "now", x: 300, y: 0, w: 300, h: 600, text: " In progress " },
    { kind: "frame", id: "other", x: 320, y: 20, w: 260, h: 560, text: "Ideas" },
  ];

  it("AC-2: the smallest column around it gives its status", () => {
    const { items } = setup(...COLUMNS);
    const at = (x: number, y = 300) => columnStatus(items(), { x, y, w: 100, h: 100 });
    expect([at(400), at(100), at(2000)]).toEqual(["doing", "done", undefined]);
  });

  it("AC-2: a drag into a column changes the status, and one undo takes both back", () => {
    const { editor, card, drag } = setup(...COLUMNS.slice(1), TASK);
    drag([[20, 50], [360, 60]], { ctrlKey: true });
    expect(card()).toMatchObject({ x: 340, status: "doing" });
    editor.undo();
    expect(card()).toMatchObject({ x: 0, status: "todo" });
    drag([[20, 50], [30, 900]], { ctrlKey: true });
    expect(card().status).toBe("todo");
  });

  it("AC-2: a new task takes the status of its column, and the next one starts afresh", () => {
    const { editor, drag, items, field, key } = setup(...COLUMNS.slice(1));
    key("k");
    drag([[450, 200]]);
    const card = items().find((item) => item.kind === "card");
    expect(card).toMatchObject({ w: 240, h: 120, status: "doing", text: "" });
    field().value = "Call Lin";
    field().fire("keydown", { key: "Enter" });
    expect(items().find((item) => item.kind === "card")).toMatchObject({ text: "Call Lin" });
    editor.setTask({ status: "blocked", person: "Ada", due: "2026-12-31" });
    expect(items().find((item) => item.kind === "card")).toMatchObject({ status: "blocked", person: "Ada", due: "2026-12-31" });
    editor.setTask({ due: "tomorrow" });
    expect(items().find((item) => item.kind === "card")).toMatchObject({ due: "2026-12-31" });
    editor.setTool({ name: "card" });
    drag([[1500, 200]]);
    expect(items().at(-1)).toMatchObject({ kind: "card", status: "todo", person: "", due: "" });
  });

  it("req-003 AC-1: the kanban template has a column for each status, and its tasks match", () => {
    const items = templateItems(allTemplates().find(({ id }) => id === "kanban") as Parameters<typeof templateItems>[0]);
    const cards = items.filter((item): item is ElementOf<"card"> => item.kind === "card");
    expect(cards.length).toBeGreaterThan(2);
    for (const card of cards) expect(columnStatus(items, card)).toBe(card.status);
    expect(items.filter((item) => item.kind === "frame").map((item) => item.text)).toEqual(["Kanban board", "To do", "Doing", "Review", "Done"]);
  });
});
