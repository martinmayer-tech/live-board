import type { BoardMedia } from "./board-media.ts";
import { addItem, cellsOf, noteItem, tagsOf, type BoardItem } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addFiles, knownFiles } from "./add-pictures.ts";
import { HIDDEN_TEXT } from "./board-session.ts";
import { itemsFromRows, MAX_ROW_ITEMS, namesColumns, rowsFromItems, type RowKind, type Rows } from "./csv-items.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { partsOf } from "./pdf-file.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { RowsDialog } = await import("./RowsDialog.tsx");

const made = (rows: Rows, kind: RowKind, named = true): BoardItem[] => {
  const result = itemsFromRows(rows, kind, named);
  if ("problem" in result) throw new Error(result.problem);
  return result.items;
};
const tag = (name: string) => (_: unknown, type: unknown) => type === name;
const call = (props: Record<string, unknown> | undefined, handler: string, event: object = {}) => (props?.[handler] as (e: unknown) => unknown)(event);

describe("0000168 REQ-001: what the rows of a file become", () => {
  it("AC-1: a table takes the rows as they are, up to its limits", () => {
    const [table] = made([["A", "B"], ["1", "two\nlines"]], "table") as [Extract<BoardItem, { kind: "table" }>];
    expect([table.kind, table.header, cellsOf(table.cells)]).toEqual(["table", true, [["A", "B"], ["1", "two\nlines"]]]);
    expect(made([["A"], ["B"]], "table", false)).toMatchObject([{ header: false }]);
    for (const rows of [Array.from({ length: 101 }, () => ["x"]), [Array.from({ length: 21 }, () => "x")], [["x".repeat(10_001)]], []]) expect(itemsFromRows(rows, "table", false)).toHaveProperty("problem");
  });

  it("AC-1: the names of the columns say what a note takes", () => {
    const rows = [["Cost", "Title", "Color", "Labels", "Written_by"], ["12", "Ship it", "pink", "web; now,web", "Ada"], ["", "Wait", "#ABCDEF", "", ""], ["", "", "pink", "", ""]];
    expect(namesColumns(rows)).toBe(true);
    const [first, second, more] = made(rows, "notes");
    expect(first).toMatchObject({ kind: "note", text: "Ship it\nCost: 12", colour: "#ffb8c6", author: "Ada", x: 0, y: 0 });
    expect(tagsOf((first as { tags: string }).tags)).toEqual(["web", "now"]);
    expect(second).toMatchObject({ text: "Wait", colour: "#abcdef", x: 216, y: 0 });
    expect(more).toBeUndefined();
  });

  it("AC-1: rows without names give their cells as lines, and a new row of notes starts after five", () => {
    expect(namesColumns([["Buy milk", "today"]])).toBe(false);
    expect(namesColumns([])).toBe(false);
    expect(made([["Buy milk", "", "today"]], "notes", false)).toMatchObject([{ text: "Buy milk\ntoday", colour: "#ffe58a" }]);
    expect(made(Array.from({ length: 6 }, (_, i) => [`n${i}`]), "notes", false)[5]).toMatchObject({ x: 0, y: 136 });
    expect(made(Array.from({ length: 49 }, (_, i) => [`n${i}`]), "notes", false)[6]).toMatchObject({ x: 1296, y: 0 });
  });

  it("AC-1: a task takes its state, its days, its person, and its points", () => {
    const rows = [["Task", "Status", "Assignee", "Start", "Deadline", "Estimate", "Tags", "Checklist"], ["Write", "In progress", " Ada ", "2027/1/5", "31.12.2027", "2,5", "web", "x One\nTwo"], ["Read", "Closed", "", "5 Jan", "2027-02-30", "many", "", ""], ["Sing", "?", "", "2027-01-05T10:00", "", "-1", "", ""]];
    expect(made(rows, "tasks")).toMatchObject([
      { kind: "card", text: "Write", status: "doing", person: "Ada", start: "2027-01-05", due: "2027-12-31", effort: 2.5, tags: "web" },
      { text: "Read", status: "done", start: "", due: "", effort: 0 },
      { text: "Sing", status: "todo", start: "2027-01-05", effort: 0 },
    ]);
    const states = ["testing", "waiting", "Started", "complete", "todo"].map((state) => [state, state]);
    expect(made([["Task", "State"], ...states], "tasks").map((item) => (item as { status: string }).status)).toEqual(["review", "blocked", "doing", "done", "todo"]);
  });

  it("AC-1: says why it takes no rows, or too many", () => {
    expect(itemsFromRows([["", ""]], "notes", false)).toEqual({ problem: "No row holds any words" });
    expect(itemsFromRows(Array.from({ length: MAX_ROW_ITEMS + 1 }, () => ["x"]), "notes", false)).toEqual({ problem: "One file gives 500 objects at most, and this one has 501 rows" });
  });
});

describe("0000168 REQ-001: objects as rows", () => {
  const h = createHarness();
  const add = (item: object) => addItem(h.doc, { x: 0, y: 0, w: 100, h: 50, ...item } as never);
  const BLANK = Array<string>(9).fill("");

  it("AC-2: each object with words gives one row, in reading order", () => {
    add({ kind: "frame", w: 400, h: 400, text: "Ideas" });
    add({ kind: "frame", x: 5, y: 5, w: 200, h: 200, text: "Inner" });
    add({ kind: "card", x: 300, y: 1000, text: "Do **it**", status: "blocked", person: "Bo", start: "2027-01-01", due: "2027-01-02", effort: 3, tags: "x,y" });
    add({ kind: "note", x: 10, y: 20, text: "One", colour: "#ffe58a", tags: "a,b", author: "Ada" });
    add({ kind: "note", x: 20, y: 500, text: "Two", colour: "#123456" });
    add({ kind: "stamp", y: 600, stamp: "👍" });
    add({ kind: "code", y: 700, text: "a = 1" });
    add({ kind: "image", y: 710, picture: "a".repeat(43), alt: "A cat" });
    add({ kind: "doc", y: 720, w: 300, h: 300, text: "# Plan\nWords" });
    add({ kind: "table", y: 2000, cells: "a\tb" });
    const [head, ...rows] = rowsFromItems(h.items());
    expect(head?.slice(0, 4)).toEqual(["Kind", "Text", "Colour", "Tags"]);
    expect(rows).toEqual([
      ["Frame", "Ideas", ...BLANK, "", "0", "0"],
      ["Frame", "Inner", ...BLANK, "Ideas", "5", "5"],
      ["Sticky note", "One", "Yellow", "a, b", "Ada", "", "", "", "", "", "", "Inner", "10", "20"],
      ["Sticky note", "Two", "#123456", "", "", "", "", "", "", "", "", "", "20", "500"],
      ["Code", "a = 1", ...BLANK, "", "0", "700"],
      ["Picture", "A cat", ...BLANK, "", "0", "710"],
      ["Document", "Plan\nWords", ...BLANK, "", "0", "720"],
      ["Task", "Do it", "", "x, y", "", "Blocked", "Bo", "2027-01-01", "2027-01-02", "3", "", "", "300", "1000"],
      ["Table", "a\tb", ...BLANK, "", "0", "2000"],
    ]);
    // The same rows make the same tasks on another board.
    expect(made([head as string[], rows[7] as string[]], "tasks")).toMatchObject([{ text: "Do it", status: "blocked", person: "Bo", due: "2027-01-02", effort: 3, tags: "x,y" }]);
  });

  it("AC-2: one table gives its own cells, and a covered note gives nothing", () => {
    const table = h.items().find((item) => item.kind === "table") as BoardItem;
    expect(rowsFromItems([table], h.items())).toEqual([["a", "b"]]);
    expect(rowsFromItems([noteItem({ id: "n", x: 0, y: 0, w: 200, h: 120, text: HIDDEN_TEXT, colour: "#ffe58a", z: 0 })])).toHaveLength(1);
  });
});

describe("0000168 REQ-001: a whole board on one page", () => {
  it("AC-3: a small board takes one part, and a large one takes several that fill it", () => {
    expect(partsOf({ x: -5, y: 7, w: 100, h: 50 })).toEqual([{ x: -5, y: 7, w: 100, h: 50 }]);
    expect(partsOf({ x: 0, y: 10, w: 3000, h: 2800 })).toEqual([{ x: 0, y: 10, w: 2800, h: 2800 }, { x: 2800, y: 10, w: 200, h: 2800 }]);
    const parts = partsOf({ x: 0, y: 0, w: 100_000, h: 90_000 });
    expect(parts.length).toBeLessThanOrEqual(36);
    expect(parts.reduce((sum, { w, h }) => sum + w * h, 0)).toBe(100_000 * 90_000);
  });
});

describe("0000168 REQ-001: the window for a file", () => {
  let h: Harness;
  const pictures = { tell: vi.fn(), add: vi.fn(), media: {} as BoardMedia };
  beforeEach(() => {
    h = createHarness();
    pictures.tell.mockClear();
  });
  const drop = (...files: File[]) => addFiles(files, pictures, h.editor);

  it("AC-1: shows the result first, and adds it in one step", async () => {
    await drop(new File(["Title,Status\nOne,done\nTwo,\n"], "plan.csv"));
    const view = mount(createElement(RowsDialog, { editor: h.editor }));
    const at = (id: string) => view.all(tag("button")).find((props) => props["data-testid"] === id);
    expect(at("rows-notes")?.["aria-pressed"]).toBe(true);
    expect(view.all(tag("input"))[0]?.["checked"]).toBe(true);
    call(at("rows-tasks"), "onClick");
    expect(h.items()).toHaveLength(0);
    call(at("rows-add"), "onClick");
    expect(h.items()).toMatchObject([{ kind: "card", text: "One", status: "done" }, { kind: "card", text: "Two" }]);
    expect(h.editor.state.get().rows).toBeNull();
    h.editor.undo();
    expect(h.items()).toHaveLength(0);
  });

  it("AC-1: names the problem, and takes the first row as words when told so", async () => {
    await drop(new File(["Title\nOne\n"], "a.tsv"));
    const view = mount(createElement(RowsDialog, { editor: h.editor }));
    call(view.all(tag("input"))[0], "onChange", { target: { checked: false } });
    call(view.all(tag("button")).find((props) => props["data-testid"] === "rows-add"), "onClick");
    expect(h.items()).toMatchObject([{ kind: "note", text: "Title" }, { kind: "note", text: "One" }]);
  });

  it("AC-1: a file without rows, or one that is too large, leaves a notice", async () => {
    const large = new File(["x"], "large.csv");
    Object.defineProperty(large, "size", { value: 5_000_001 });
    await drop(new File([""], "empty.csv"));
    await drop(large);
    expect(pictures.tell.mock.calls).toEqual([["empty.csv didn't open: it holds no rows."], ["large.csv didn't open: it is over 5 MB."]]);
    expect(h.editor.state.get().rows).toBeNull();
    expect(knownFiles([new File([""], "a.CSV"), new File([""], "b", { type: "text/csv" }), new File([""], "c.xlsx")])).toHaveLength(2);
  });

  it("AC-1: a person who only looks gets no window", async () => {
    h.editor.setReadOnly(true);
    await drop(new File(["a\nb"], "a.csv"));
    expect(h.editor.state.get().rows).toBeNull();
  });
});
