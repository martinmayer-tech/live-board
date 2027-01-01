import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  BoardModelError, MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, MAX_TABLE_TEXT, addItem, beginCellEdit, cellAt, cellsOf, columnShares, deleteColumn, deleteItems, deleteRow, insertColumn, insertRow, joinCells, joinShares,
  listItems, rebuildBoard, updateItems, type ElementOf,
} from "../src/index.ts";

const START = "Name\tTeam\nAda\tMaths\nLin\tArt";
function board(cells = START, extra: object = {}) {
  const doc = new Y.Doc();
  addItem(doc, { kind: "table", id: "t", x: 0, y: 0, w: 200, h: 90, cells, ...extra });
  return doc;
}
const table = (doc: Y.Doc) => listItems(doc).find((item) => item.id === "t") as ElementOf<"table">;
const cells = (doc: Y.Doc) => table(doc).cells;
/** Two pages of one board. `meet` brings each up to date. */
function pair(start = START) {
  const a = board(start);
  const b = new Y.Doc();
  const meet = () => {
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  };
  meet();
  return { a, b, meet };
}

describe("req-001-tables: the cells of a table", () => {
  it("AC-1: reads rows of one length, and new lines inside a cell", () => {
    expect(cellsOf("a\tb\nc")).toEqual([["a", "b"], ["c", ""]]);
    expect(cellsOf("")).toEqual([[""]]);
    expect(joinCells([["a\nb", "c\td"], ["e", "\r\n"]])).toBe("a\u2028b\tc d\ne\t\u2028");
    expect(cellAt("a\u2028b\tc", 0, 0)).toBe("a\nb");
    expect([cellAt("a", 1, 0), cellAt("a", 0, 1)]).toEqual([undefined, undefined]);
    const big = Array.from({ length: MAX_TABLE_ROWS + 1 }, () => "\t".repeat(MAX_TABLE_COLUMNS)).join("\n");
    expect([cellsOf(big).length, cellsOf(big)[0]?.length]).toEqual([MAX_TABLE_ROWS, MAX_TABLE_COLUMNS]);
  });

  it("AC-1: stores a table, and refuses one that is too large or holds bad fields", () => {
    expect(table(board())).toMatchObject({ kind: "table", cells: START, columns: "", header: true, fontSize: 14, fill: "#ffffff", stroke: "#c9c9c2" });
    const bad: object[] = [
      { cells: "x".repeat(MAX_TABLE_TEXT + 1) }, { cells: "a\rb" }, { cells: "\n".repeat(MAX_TABLE_ROWS) }, { cells: "\t".repeat(MAX_TABLE_COLUMNS) }, { cells: 3 },
      { columns: "0,1" }, { columns: "1,,2" }, { columns: "12345" }, { columns: 4 }, { header: "yes" },
    ];
    for (const extra of bad) expect(() => board(START, extra), JSON.stringify(extra).slice(0, 60)).toThrow(BoardModelError);
    const largest = "x".repeat(MAX_TABLE_TEXT);
    expect(cells(board(largest))).toBe(largest);
    expect(cells(rebuildBoard(board(largest)))).toBe(largest);
    expect(table(board(START, { header: false, columns: "1,20,9999" })).columns).toBe("1,20,9999");
  });

  it("AC-1: gives each column its share of the width", () => {
    expect(columnShares("", 2)).toEqual([1, 1]);
    expect(columnShares("100,300", 3)).toEqual([100, 300, 200]);
    expect(columnShares("100,300", 1)).toEqual([100]);
    expect(joinShares([50, 150])).toBe("250,750");
    expect(joinShares([1, 100_000])).toBe("1,1000");
  });

  it("AC-2: adds rows and columns, and keeps the size of the others", () => {
    const doc = board();
    expect([insertRow(doc, "t", 1), cells(doc)]).toEqual([true, "Name\tTeam\n\t\nAda\tMaths\nLin\tArt"]);
    expect(table(doc).h).toBe(120);
    insertRow(doc, "t", 0);
    insertRow(doc, "t", 5);
    expect(cells(doc)).toBe("\t\nName\tTeam\n\t\nAda\tMaths\nLin\tArt\n\t");
    const wide = board("a\tb\nc\td", { columns: "100,300" });
    expect([insertColumn(wide, "t", 1), cells(wide), table(wide).columns, table(wide).w]).toEqual([true, "a\t\tb\nc\t\td", "200,200,600", 250]);
    insertColumn(wide, "t", 0);
    expect([cells(wide), table(wide).columns]).toEqual(["\ta\t\tb\n\tc\t\td", "167,167,167,500"]);
    insertColumn(wide, "t", 4);
    expect(cells(wide)).toBe("\ta\t\tb\t\n\tc\t\td\t");
    const plain = board();
    insertColumn(plain, "t", 2);
    expect([table(plain).columns, table(plain).w]).toEqual(["", 300]);
  });

  it("AC-2: changes a table with rows and cells of any length", () => {
    const doc = board("a\tbb\tccc\ndddd\te\tff\n\tggg\th", { columns: "100,200,300" });
    insertRow(doc, "t", 1);
    expect(cells(doc)).toBe("a\tbb\tccc\n\t\t\ndddd\te\tff\n\tggg\th");
    insertColumn(doc, "t", 2);
    expect([cells(doc), table(doc).columns]).toEqual(["a\tbb\t\tccc\n\t\t\t\ndddd\te\t\tff\n\tggg\t\th", "125,250,250,375"]);
    deleteColumn(doc, "t", 1);
    expect(cells(doc)).toBe("a\t\tccc\n\t\t\ndddd\t\tff\n\t\th");
    deleteColumn(doc, "t", 0);
    expect(cells(doc)).toBe("\tccc\n\t\n\tff\n\th");
  });

  it("AC-2: removes rows and columns, but never the last", () => {
    const doc = board("a\tb\tc\nd\te\tf\ng\th\ti", { columns: "100,200,300", w: 600 });
    expect([deleteRow(doc, "t", 1), cells(doc), table(doc).h]).toEqual([true, "a\tb\tc\ng\th\ti", 60]);
    deleteRow(doc, "t", 0);
    expect([cells(doc), deleteRow(doc, "t", 0), deleteRow(doc, "t", 7)]).toEqual(["g\th\ti", false, false]);
    expect([deleteColumn(doc, "t", 1), cells(doc), table(doc).columns, table(doc).w]).toEqual([true, "g\ti", "250,750", 400]);
    expect([deleteColumn(doc, "t", 2), deleteColumn(doc, "t", -1)]).toEqual([false, false]);
    deleteColumn(doc, "t", 0);
    expect([cells(doc), deleteColumn(doc, "t", 0)]).toEqual(["i", false]);
    const last = board("a\tb\nc\td");
    deleteRow(last, "t", 1);
    deleteColumn(last, "t", 1);
    expect(cells(last)).toBe("a");
  });

  it("AC-2: a full table takes no more, and a table that is gone throws", () => {
    const tall = board("\n".repeat(MAX_TABLE_ROWS - 1));
    const wide = board("\t".repeat(MAX_TABLE_COLUMNS - 1));
    const long = board("x".repeat(MAX_TABLE_TEXT));
    expect([insertRow(tall, "t", 1), insertColumn(wide, "t", 1), insertRow(long, "t", 1), insertColumn(long, "t", 1)]).toEqual([false, false, false, false]);
    expect(() => insertRow(tall, "gone", 0)).toThrow(BoardModelError);
    const note = board();
    addItem(note, { kind: "card", id: "c", x: 0, y: 0, w: 9, h: 9 });
    expect(() => insertRow(note, "c", 0)).toThrow("table not found: c");
  });

  it("AC-1: writes one cell, with its new lines, and leaves the others alone", () => {
    const doc = board();
    const edit = beginCellEdit(doc, "t", 1, 1);
    expect([edit.text, edit.commit("Maths\nand\tlogic"), edit.commit("again")]).toEqual(["Maths", true, false]);
    expect(cells(doc)).toBe("Name\tTeam\nAda\tMaths\u2028and logic\nLin\tArt");
    expect(beginCellEdit(doc, "t", 1, 1).text).toBe("Maths\nand logic");
    const same = beginCellEdit(doc, "t", 0, 0);
    expect(same.commit("Name")).toBe(true);
    expect(beginCellEdit(doc, "t", 0, 0).commit("")).toBe(true);
    beginCellEdit(doc, "t", 0, 0).commit("Who");
    expect(cells(doc)).toBe("Who\tTeam\nAda\tMaths\u2028and logic\nLin\tArt");
    expect(() => beginCellEdit(doc, "t", 9, 0)).toThrow("no such cell");
    expect(() => beginCellEdit(doc, "t", 0, 9)).toThrow("no such cell");
  });

  it("AC-1: changes the middle of a word in any cell", () => {
    const doc = board();
    beginCellEdit(doc, "t", 1, 1).commit("Music");
    beginCellEdit(doc, "t", 2, 0).commit("Ln");
    expect(cells(doc)).toBe("Name\tTeam\nAda\tMusic\nLn\tArt");
  });

  it("AC-1: fills up short rows before a person writes in them", () => {
    const doc = board("a\tb\tc\nd\n");
    beginCellEdit(doc, "t", 2, 2).commit("z");
    expect(cells(doc)).toBe("a\tb\tc\nd\t\t\n\t\tz");
  });

  it("AC-3: two people write in two cells and in one cell, and all words stay", () => {
    const { a, b, meet } = pair("one\ttwo\n\t");
    const mine = beginCellEdit(a, "t", 0, 0);
    const theirs = beginCellEdit(b, "t", 0, 1);
    const empty = beginCellEdit(b, "t", 1, 0);
    mine.commit("one more");
    theirs.commit("two more");
    empty.commit("new");
    meet();
    expect(cells(a)).toBe("one more\ttwo more\nnew\t");
    expect(cells(b)).toBe(cells(a));
    const [left, right] = [beginCellEdit(a, "t", 0, 0), beginCellEdit(b, "t", 0, 0)];
    left.commit("only one more");
    right.commit("one more time");
    meet();
    expect(cellAt(cells(a), 0, 0)).toBe("only one more time");
  });

  it("AC-3: words land in the cell that a person opened, when rows and columns come before it", () => {
    for (const change of [(doc: Y.Doc) => insertRow(doc, "t", 1), (doc: Y.Doc) => insertColumn(doc, "t", 1), (doc: Y.Doc) => insertRow(doc, "t", 0), (doc: Y.Doc) => deleteRow(doc, "t", 0)]) {
      const { a, b, meet } = pair("a\tb\n\tempty\nc\td");
      const full = beginCellEdit(a, "t", 2, 1);
      const blank = beginCellEdit(a, "t", 1, 0);
      change(b);
      meet();
      full.commit("d!");
      blank.commit("words");
      const rows = cellsOf(cells(a));
      expect(rows.some((row) => row[0] === "words" && row.at(-1) === "empty")).toBe(true);
      expect(rows.some((row) => row[0] === "c" && row.at(-1) === "d!")).toBe(true);
    }
  });

  it("AC-3: words follow a cell whose neighbours go, and stay out of the cells of others", () => {
    const write = (start: string, row: number, column: number, change: (doc: Y.Doc) => void) => {
      const { a, b, meet } = pair(start);
      const cell = beginCellEdit(a, "t", row, column);
      change(b);
      meet();
      return [cell.commit("new"), cells(a)];
    };
    expect(write("a\tb\n\t", 1, 0, (doc) => deleteRow(doc, "t", 0))).toEqual([true, "new\t"]);
    expect(write("a\t\tc", 0, 1, (doc) => deleteColumn(doc, "t", 0))).toEqual([true, "new\tc"]);
    expect(write("a\tb\n\t\nc\td", 1, 0, (doc) => deleteRow(doc, "t", 1))).toEqual([false, "a\tb\nc\td"]);
    expect(write("a\tb\n\t\nc\td", 1, 1, (doc) => deleteRow(doc, "t", 1))).toEqual([false, "a\tb\nc\td"]);
    expect(write("\tb", 0, 0, (doc) => deleteColumn(doc, "t", 0))).toEqual([false, "b"]);
    expect(write("\tb\nc\td", 0, 0, (doc) => insertColumn(doc, "t", 1))).toEqual([true, "new\t\tb\nc\t\td"]);
    expect(write("ab", 0, 0, (doc) => beginCellEdit(doc, "t", 0, 0).commit(""))).toEqual([true, "new"]);
    expect(write("", 0, 0, () => {})).toEqual([true, "new"]);
    expect(write("\nb", 0, 0, () => {})).toEqual([true, "new\nb"]);
    expect(write("\nb", 0, 0, (doc) => insertRow(doc, "t", 0))).toEqual([true, "\nnew\nb"]);
  });

  it("AC-3: words land in a cell that others emptied, and not where they removed the cell with its words", () => {
    const write = (start: string, column: number, change: (doc: Y.Doc) => void) => {
      const { a, b, meet } = pair(start);
      const cell = beginCellEdit(a, "t", 0, column);
      change(b);
      meet();
      return [cell.commit("new"), cells(a)];
    };
    expect(write("ab\ty", 0, (doc) => beginCellEdit(doc, "t", 0, 0).commit(""))).toEqual([true, "new\ty"]);
    expect(write("x\tab\ty", 1, (doc) => deleteColumn(doc, "t", 1))).toEqual([false, "x\ty"]);
    expect(write("ab\ty", 0, (doc) => deleteColumn(doc, "t", 0))).toEqual([false, "y"]);
    expect(write("a\t\tc", 1, (doc) => deleteColumn(doc, "t", 2))).toEqual([true, "a\tnew"]);
    const shorter = (doc: Y.Doc) => {
      beginCellEdit(doc, "t", 0, 1).commit("c");
      deleteColumn(doc, "t", 0);
    };
    expect(write("x\tabc\ty", 1, shorter)).toEqual([true, "new\ty"]);
  });

  it("AC-3: words for a cell or a table that is gone go nowhere", () => {
    const { a, b, meet } = pair();
    const cell = beginCellEdit(a, "t", 1, 1);
    deleteRow(b, "t", 1);
    meet();
    expect([cell.commit("lost"), cells(a)]).toEqual([false, "Name\tTeam\nLin\tArt"]);
    const left = beginCellEdit(a, "t", 0, 0);
    deleteItems(a, ["t"]);
    expect(left.commit("lost")).toBe(false);
  });

  it("AC-1: a cell stops at the limit of the table", () => {
    const doc = board("x".repeat(MAX_TABLE_TEXT - 2) + "\t");
    expect(() => beginCellEdit(doc, "t", 0, 1).commit("ab")).toThrow(BoardModelError);
    beginCellEdit(doc, "t", 0, 1).commit("a");
    expect(cells(doc)).toHaveLength(MAX_TABLE_TEXT);
    const full = board("x".repeat(MAX_TABLE_TEXT - 4) + "\tabc");
    expect(beginCellEdit(full, "t", 0, 1).commit("axc")).toBe(true);
    expect(() => beginCellEdit(full, "t", 0, 1).commit("axyc")).toThrow(`a table holds at most ${MAX_TABLE_TEXT} characters`);
    expect(beginCellEdit(full, "t", 0, 1).text).toBe("axc");
    updateItems(doc, new Map([["t", { cells: "short" }]]));
    expect(cells(doc)).toBe("short");
  });
});
