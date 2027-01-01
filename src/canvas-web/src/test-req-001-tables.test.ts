import { addItem, cellsOf, type BoardItem, type ElementOf } from "board-model";
import { describe, expect, it } from "vitest";
import { createHarness, type FakeField } from "./editor-harness.ts";
import { describeSelection } from "./describe-items.ts";
import { findItems } from "./find-items.ts";
import { itemSvg } from "./item-svg.ts";
import { itemsFromText } from "./paste-text.ts";
import { cellBox, cellUnder, edgeNear, tableLayout } from "./table-layout.ts";

const measure = (text: string, size: number, bold: boolean) => text.length * size * (bold ? 0.6 : 0.5);
const START = "Name\tTeam\nAda\tMaths";

function setup(extra: object = {}) {
  const harness = createHarness();
  addItem(harness.doc, { kind: "table", id: "t", x: 0, y: 0, w: 200, h: 100, cells: START, ...extra });
  const table = () => harness.item("t") as ElementOf<"table">;
  const field = () => harness.textarea() as FakeField;
  const press = (key: string, more: object = {}) => field().fire("keydown", { key, ...more });
  const write = (text: string) => (field().value = text);
  return { ...harness, table, field, press, write };
}

describe("req-001-tables: where the cells are (ADR-0136)", () => {
  const item = setup({ columns: "1,3" }).table();

  it("AC-1: shares the width by column, and gives a row the height of its longest cell", () => {
    const { xs, ys, least } = tableLayout(item, measure);
    expect(xs).toEqual([0, 50, 200]);
    expect(ys).toEqual([0, 50, 100]);
    expect(least).toBeCloseTo(2 * (14 * 1.3 + 14));
    const tall = tableLayout({ ...item, h: 10, cells: "a\tb\nword word word\tb" }, measure);
    expect(tall.ys.map(Math.round)).toEqual([0, 32, 101]);
    expect(tableLayout(item, measure)).toBe(tableLayout(item, measure));
  });

  it("AC-1: finds the cell and the column line under a point", () => {
    expect(cellBox(item, { row: 1, column: 1 }, measure)).toEqual({ x: 50, y: 50, w: 150, h: 50 });
    expect(cellBox(item, { row: 9, column: 9 }, measure)).toEqual({ x: 50, y: 50, w: 150, h: 50 });
    expect([cellUnder(item, { x: 10, y: 10 }, measure), cellUnder(item, { x: 60, y: 51 }, measure), cellUnder(item, { x: -5, y: 500 }, measure)]).toEqual([{ row: 0, column: 0 }, { row: 1, column: 1 }, { row: 1, column: 0 }]);
    expect([edgeNear(item, { x: 53, y: 20 }, 4, measure), edgeNear(item, { x: 60, y: 20 }, 4, measure), edgeNear(item, { x: 200, y: 20 }, 4, measure), edgeNear(item, { x: 50, y: 101 }, 4, measure), edgeNear(item, { x: 50, y: -1 }, 4, measure)]).toEqual([0, undefined, undefined, undefined, undefined]);
  });

  it("AC-1: draws the head, the lines, and the words of each cell in an SVG file", () => {
    const nodes = itemSvg({ ...item, cells: "Name\t\n**Ada**\tx" }, measure);
    expect(nodes.filter((node) => node.tag === "rect").map((node) => node.attrs["height"])).toEqual([100, 50]);
    expect(nodes.filter((node) => node.tag === "polyline")).toHaveLength(6);
    const texts = nodes.filter((node) => node.tag === "text");
    expect(texts.map((node) => node.children?.[0]?.text)).toEqual(["Name", "Ada", "x"]);
    expect(texts.map((node) => node.attrs["fontWeight"])).toEqual([700, undefined, undefined]);
    expect(texts[1]?.children?.[0]?.attrs["fontWeight"]).toBe(700);
    const plain = itemSvg({ ...item, header: false, stroke: "none", fill: "none" }, measure);
    expect(plain.map((node) => node.tag)).toEqual(["rect", "text", "text", "text", "text"]);
    expect(plain[0]?.attrs["fill"]).toBe("none");
  });
});

describe("req-001-tables: a person writes in a table", () => {
  it("AC-1: a double click opens the cell there, and Tab and Enter go on", () => {
    const { editor, table, field, press, write, textarea } = setup();
    editor.doubleClick({ x: 150, y: 80 });
    expect(field()).toMatchObject({ value: "Maths", ariaLabel: "Row 2, column 2" });
    write("Logic");
    press("Tab", { shiftKey: true });
    expect(field().value).toBe("Ada");
    press("Tab");
    expect(field().value).toBe("Logic");
    press("Tab");
    // Past the last cell, a new row begins.
    expect(field()).toMatchObject({ value: "", ariaLabel: "Row 3, column 1" });
    write("Lin");
    press("Enter");
    expect(textarea()).toBeNull();
    expect(cellsOf(table().cells)).toEqual([["Name", "Team"], ["Ada", "Logic"], ["Lin", ""]]);
    expect(editor.state.get().cell).toEqual({ row: 2, column: 0 });
    editor.openText("t");
    expect(field().value).toBe("Lin");
    press("Escape");
    editor.undo();
    expect(cellsOf(table().cells)[2]).toEqual(["", ""]);
    editor.undo();
    expect(cellsOf(table().cells)).toHaveLength(2);
  });

  it("AC-1: Enter goes down a column, and Shift with Tab stops at the first cell", () => {
    const { editor, press, field, textarea } = setup();
    editor.select(["t"]);
    editor.openText("t");
    expect(field().value).toBe("Name");
    press("Enter");
    expect(field().value).toBe("Ada");
    press("Escape");
    editor.doubleClick({ x: 5, y: 5 });
    press("Tab", { shiftKey: true });
    expect(textarea()).toBeNull();
  });

  it("AC-1: a table grows with its words, and a full one adds no row", () => {
    const { editor, table, field, press, write } = setup({ h: 40, cells: "\n".repeat(99) });
    editor.select(["t"]);
    editor.openText("t");
    write("kept");
    press("Escape");
    // The rows need more room than the table had.
    expect([table().h, cellsOf(table().cells)[0]]).toEqual([expect.closeTo(100 * (14 * 1.3 + 14)), ["kept"]]);
    const before = table().h;
    editor.openText("t");
    write("a\nb\nc");
    press("Enter");
    expect(table().h).toBeGreaterThan(before);
    editor.doubleClick({ x: 5, y: table().h - 1 });
    expect(field().ariaLabel).toBe("Row 100, column 1");
    press("Tab");
    expect(cellsOf(table().cells)).toHaveLength(100);
  });

  it("AC-2: the buttons change the rows and columns at the chosen cell", () => {
    const { editor, table, drag } = setup();
    drag([[150, 20]]);
    expect(editor.state.get()).toMatchObject({ cell: { row: 0, column: 1 }, cellBox: { left: 100, top: 0, width: 100, height: 50 } });
    editor.changeTable("rowBelow");
    expect([table().cells, editor.state.get().cell]).toEqual(["Name\tTeam\n\t\nAda\tMaths", { row: 1, column: 1 }]);
    editor.changeTable("rowAbove");
    editor.changeTable("deleteRow");
    editor.changeTable("columnRight");
    expect([table().cells, editor.state.get().cell]).toEqual(["Name\tTeam\t\n\t\t\nAda\tMaths\t", { row: 1, column: 2 }]);
    editor.changeTable("columnLeft");
    editor.changeTable("deleteColumn");
    editor.changeTable("deleteColumn");
    expect([table().cells, editor.state.get().cell]).toEqual([START.replace("\n", "\n\t\n"), { row: 1, column: 1 }]);
    editor.undo();
    expect(table().cells).toBe("Name\tTeam\t\n\t\t\nAda\tMaths\t");
    editor.select([]);
    expect(editor.state.get()).toMatchObject({ cell: null, cellBox: null });
    editor.changeTable("rowBelow");
    editor.widenColumn(1);
    expect(cellsOf(table().cells)).toHaveLength(3);
  });

  it("AC-2: a table without a chosen cell changes at its end", () => {
    const { editor, table } = setup();
    editor.select(["t"]);
    editor.changeTable("rowBelow");
    expect(table().cells).toBe(`${START}\n\t`);
  });

  it("AC-2: a drag on a line, and the buttons, change the width of a column", () => {
    const { editor, table, drag, helpers } = setup();
    editor.select(["t"]);
    drag([[101, 20], [131, 20]]);
    expect([table().columns, table().w, table().x]).toEqual(["650,350", 200, 0]);
    drag([[130, 20], [900, 20]]);
    expect(table().columns).toBe("880,120");
    editor.undo();
    editor.undo();
    expect(table().columns).toBe("");
    drag([[20, 20]]);
    editor.widenColumn(1);
    expect([table().columns, table().w]).toEqual(["545,455", 220]);
    editor.widenColumn(-1);
    expect(table().w).toBeCloseTo(200);
    // Away from a line, the press moves the table.
    drag([[20, 20], [60, 20]], { ctrlKey: true });
    expect(table().x).toBe(40);
    expect(helpers().lines).toBe(0);
  });

  it("AC-1: the tool draws a table with cells of a usual size, and opens the first", () => {
    const { editor, drag, items, field, key } = setup();
    key("b");
    expect(editor.state.get().tool).toEqual({ name: "table" });
    drag([[300, 200], [630, 330]]);
    const drawn = items().find((item) => item.id !== "t") as ElementOf<"table">;
    expect(cellsOf(drawn.cells)).toEqual([["", ""], ["", ""], ["", ""], ["", ""]]);
    expect(field().ariaLabel).toBe("Row 1, column 1");
    editor.closeText(true);
    editor.setTool({ name: "table" });
    drag([[1000, 1000]]);
    expect(cellsOf((items().at(-1) as ElementOf<"table">).cells)).toEqual(Array.from({ length: 3 }, () => ["", "", ""]));
  });

  it("AC-1: a viewer and a lock keep the cells shut", () => {
    const { editor, textarea } = setup({ locked: true });
    editor.openText("t");
    editor.doubleClick({ x: 5, y: 5 });
    editor.setReadOnly(true);
    editor.doubleClick({ x: 5, y: 5 });
    expect(textarea()).toBeNull();
  });
});

describe("req-001-tables: tables beside other programs", () => {
  it("AC-3: cells from a spreadsheet become a table", () => {
    const [table, more] = itemsFromText("Name\tTeam\r\n Ada \tA long name of a team\r\n\t\r\n") as [ElementOf<"table">, BoardItem?];
    expect(more).toBeUndefined();
    expect(cellsOf(table.cells)).toEqual([["Name", "Team"], ["Ada", "A long name of a team"], ["", ""]]);
    expect(table).toMatchObject({ kind: "table", w: 80 + 24 + 21 * 8, h: 99, columns: "294,706", header: true });
    expect(itemsFromText("a\tb")).toMatchObject([{ kind: "table", header: false }]);
    for (const other of ["a\tb\nno cells", Array.from({ length: 101 }, () => "a\tb").join("\n"), `${"x".repeat(10_000)}\ty`]) expect(itemsFromText(other)[0]?.kind).not.toBe("table");
  });

  it("AC-3: a copy gives a spreadsheet its cells", () => {
    const { editor } = setup({ cells: "a\u2028b\tc\nd\te" });
    const data = new Map<string, string>();
    editor.select(["t"]);
    editor.copy({ setData: (type: string, value: string) => data.set(type, value) } as unknown as DataTransfer);
    expect(data.get("text/plain")).toBe("a b\tc\nd\te");
  });

  it("AC-3: the search and a screen reader read the cells", () => {
    const table = setup({ cells: "Name\tTeam\n**Ada**\tMaths" }).table();
    expect(findItems([table], "ada")).toEqual([table]);
    expect(findItems([table], "grace")).toEqual([]);
    expect(describeSelection([table], [table])).toBe("Table: Name, Team. Ada, Maths. 2 rows and 2 columns");
  });
});
