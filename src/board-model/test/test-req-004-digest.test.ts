import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addItem, deleteItems, digestOf, encodeInk, joinSteps, MAX_MARKS, MAX_WORDS, placesOf, readSession, setPrivate, updateItems, type NewItem } from "../src/index.ts";

const board = (...items: NewItem[]) => {
  const doc = new Y.Doc();
  return { doc, ids: items.map((item) => addItem(doc, item)) };
};
const note = (text: string, more: object = {}): NewItem => ({ kind: "note", x: 0, y: 0, w: 200, h: 200, colour: "#ffd166", text, ...more });
const PICTURE = "a".repeat(43);
const POINTS = encodeInk([{ x: 0, y: 0 }, { x: 400, y: 400 }]).points;
const size = { x: 0, y: 0, w: 400, h: 400 };

describe("0000163 REQ-002 AC-3: the sketch of a board", () => {
  it("draws each object in a place that fits a small picture, back to front", () => {
    const { doc } = board({ kind: "frame", x: -100, y: -100, w: 1000, h: 500, text: "Plan", fill: "none" }, note("a"), { kind: "shape", shape: "ellipse", x: 400, y: 0, w: 200, h: 100, fill: "#06d6a0" } as unknown as NewItem);
    const { sketch } = digestOf(doc);
    expect([sketch.w, sketch.h]).toEqual([400, 200]);
    expect(sketch.marks.map(([kind, ...at]) => [kind, ...at.slice(0, 4)])).toEqual([["outline", 0, 0, 400, 200], ["box", 40, 40, 80, 80], ["round", 200, 40, 80, 40]]);
    expect(sketch.marks[1]?.[5]).toBe("#ffd166");
  });

  it("an empty board has an empty sketch, and a full one keeps its largest objects", () => {
    expect(digestOf(new Y.Doc())).toEqual({ sketch: { w: 0, h: 0, marks: [] }, words: "", items: "" });
    const { doc } = board(...Array.from({ length: MAX_MARKS + 5 }, (_, i) => note("", { x: i * 60, w: 40 + (i % 2), h: 40 })), note("big", { y: 500, w: 900, h: 900 }));
    const { marks } = digestOf(doc).sketch;
    expect(marks).toHaveLength(MAX_MARKS);
    expect(Math.max(...marks.map(([, , , w]) => w))).toBe(49);
  });
});

describe("0000163 REQ-004: the words of a board", () => {
  it("AC-1: holds the words of each object on a line of its own", () => {
    const { doc, ids } = board(note("Order\nthe  cake"), note(" "), note("Call Ada"));
    const { words, items } = digestOf(doc);
    expect([words, items]).toEqual(["Order the cake\nCall Ada", `${ids[0]}\n${ids[2]}`]);
  });

  it("AC-3: leaves private writing out, also of its size in the sketch", () => {
    const { doc, ids } = board(note("open"), note("surprise", { x: 5000 }));
    setPrivate(doc, true);
    updateItems(doc, new Map([[ids[1]!, { by: `${readSession(doc).round}_x` }]]));
    expect(digestOf(doc).words).toBe("open");
    expect(digestOf(doc).sketch.marks).toHaveLength(1);
    setPrivate(doc, false);
    expect(digestOf(doc).words).toBe("open\nsurprise");
    deleteItems(doc, [ids[0]!]);
    expect(digestOf(doc).words).toBe("surprise");
  });

  it("keeps a limit on the words, and goes on with the objects that fit", () => {
    const long = "x".repeat(2000);
    const { doc } = board(...Array.from({ length: 105 }, () => note(long)), note("short"));
    const { words, items } = digestOf(doc);
    expect(words.length).toBeLessThanOrEqual(MAX_WORDS);
    expect(words.endsWith("\nshort")).toBe(true);
    expect([items.split("\n").length, words.split("\n").length]).toEqual([100, 100]);
  });

  it("AC-2: finds the objects that hold a word, and shows the words around it", () => {
    const words = ["Order the cake", "nothing here", `${"a ".repeat(200)}CAKE${" b".repeat(200)}`, "cake and order"].join("\n");
    const at = { words, items: "a\nb\nc\nd" };
    expect(placesOf(at, ["cake"], 9).map(({ item }) => item).sort()).toEqual(["a", "c", "d"]);
    expect(placesOf(at, ["cake", "order"], 9).map(({ item }) => item).slice(0, 2).sort()).toEqual(["a", "d"]);
    expect([placesOf(at, ["cake"], 2).length, placesOf(at, ["none"], 9), placesOf({ words: "", items: "" }, ["cake"], 9)]).toEqual([2, [], []]);
    const long = placesOf(at, ["cake"], 9).find(({ item }) => item === "c")!.words;
    expect(long).toContain("CAKE");
    expect(long.length).toBeLessThan(200);
  });

  it("AC-2: a cut in front of the words shows as dots, and the first word decides the place", () => {
    const words = `cake first\n${"a ".repeat(30)}cake and ${"b ".repeat(100)}order\n${"c".repeat(30)}cake`;
    const found = placesOf({ words, items: "a\nb\nc" }, ["order", "cake"], 9);
    expect(found.find(({ item }) => item === "a")?.words).toBe("cake first");
    expect(found.find(({ item }) => item === "b")?.words).toBe(`…${"a ".repeat(15)}cake and ${"b ".repeat(40)}b`);
    expect(found.find(({ item }) => item === "c")?.words).toBe(`${"c".repeat(30)}cake`);
  });

  it("AC-1: keeps the steps of a card apart", () => {
    const steps = joinSteps([{ text: "Bake", done: true }, { text: "Ship", done: false }]);
    expect(digestOf(board({ kind: "card", ...size, text: "Cake", steps }).doc).words).toBe("Cake Bake Ship");
  });

  it("AC-1: reads the words of each kind, and a picture by its description", () => {
    const { doc } = board(
      note("**Bold** idea", { tags: "urgent" }), { kind: "card", ...size, text: "Ship", person: "Ada" }, { kind: "text", ...size, text: "Title" },
      { kind: "code", ...size, text: "let  a = 1" }, { kind: "table", ...size, cells: "Name\tDay\nBo\tMonday" } as unknown as NewItem,
    );
    expect(digestOf(doc).words.split("\n")).toEqual(["Bold idea urgent", "Ship Ada", "Title", "let a = 1", "Name Day Bo Monday"]);
  });
});

describe("0000163 REQ-002 AC-3: the mark of each kind", () => {
  const marks = (...items: NewItem[]) => digestOf(board(...items).doc).sketch.marks;
  it("shows a line for a connector, from end to end", () => {
    const { doc, ids } = board(note(""), note("", { x: 800 }));
    addItem(doc, { kind: "connector", from: ids[0]!, to: ids[1]!, fromX: 0, fromY: 0, toX: 0, toY: 0, stroke: "#d62828" } as unknown as NewItem);
    const line = digestOf(doc).sketch.marks.find(([kind]) => kind === "line");
    expect(line).toEqual(["line", 80, 40, 320, 40, "#d62828"]);
  });

  it("shows an outline for a shape without a fill, and nothing for empty text", () => {
    expect(marks({ kind: "shape", shape: "rect", x: 0, y: 0, w: 100, h: 100, fill: "none", stroke: "#123456" } as unknown as NewItem)).toEqual([["outline", 0, 0, 400, 400, "#123456"]]);
    expect(marks({ kind: "shape", shape: "rect", x: 0, y: 0, w: 100, h: 100, fill: "#abcdef" } as unknown as NewItem)).toEqual([["box", 0, 0, 400, 400, "#abcdef"]]);
    expect(marks({ kind: "text", ...size, text: "" })).toEqual([]);
    expect(marks({ kind: "text", x: 0, y: 0, w: 200, h: 100, text: "Hi", fontSize: 40, textColour: "#111111" })).toEqual([["box", 0, 0, 400, 40, "#111111"]]);
  });

  it("shows code dark or light, and a card, a table, and a frame with their fill", () => {
    const first = (item: object) => marks({ ...size, ...item } as unknown as NewItem)[0]?.[5];
    expect([first({ kind: "code", text: "a", dark: true }), first({ kind: "code", text: "a", dark: false })]).toEqual(["#1f2328", "#aeb4bd"]);
    expect([first({ kind: "card", text: "a", fill: "#abcdef" }), first({ kind: "frame", text: "", fill: "#fedcba" }), first({ kind: "frame", text: "", fill: "none" })]).toEqual(["#abcdef", "#fedcba", "#aeb4bd"]);
  });

  it("shows each round shape as round, and one with corners as a box", () => {
    const kind = (shape: string) => marks({ kind: "shape", ...size, shape, fill: "#abcdef" } as unknown as NewItem)[0]?.[0];
    const round = ["ellipse", "cloud", "junction", "joinOr", "eventMiddle", "eventEnd", "eventMessage", "eventTimer"];
    expect(round.filter((shape) => kind(shape) !== "round")).toEqual([]);
    expect([kind("diamond"), kind("gatewayOnly")]).toEqual(["box", "box"]);
  });

  it("tells every kind apart", () => {
    const size2 = { ...size, stroke: "#123456" };
    const first = (item: object) => marks({ ...size2, ...item } as unknown as NewItem)[0];
    const box = (kind: string, colour: string) => [kind, 0, 0, 400, 400, colour];
    expect(first({ kind: "image", picture: PICTURE, alt: "A cake" })).toEqual(box("box", "#aeb4bd"));
    expect(first({ kind: "icon", path: "M3 3L9 9", name: "star" })).toEqual(box("outline", "#123456"));
    expect(first({ kind: "ink", points: POINTS })?.[0]).toBe("outline");
    expect(first({ kind: "stamp", stamp: "🚀" })).toBeUndefined();
    expect([first({ kind: "table", cells: "a", fill: "#abcdef" }), first({ kind: "table", cells: "a", fill: "none" })]).toEqual([box("box", "#abcdef"), box("outline", "#aeb4bd")]);
    expect([first({ kind: "card", fill: "none" }), first({ kind: "code", text: "a", dark: false })]).toEqual([box("box", "#aeb4bd"), box("box", "#aeb4bd")]);
  });

  it("gives a picture and an icon words, and drawn things none", () => {
    const { doc } = board(
      { ...size, kind: "image", picture: PICTURE, alt: "A cake" } as unknown as NewItem, { ...size, kind: "icon", path: "M3 3L9 9", name: "star" } as unknown as NewItem,
      { ...size, kind: "ink", points: POINTS } as unknown as NewItem, { ...size, kind: "stamp", stamp: "🚀" } as unknown as NewItem, { ...size, kind: "code", text: "*a* _b_" } as unknown as NewItem,
    );
    expect(digestOf(doc).words.split("\n")).toEqual(["A cake", "star", "*a* _b_"]);
  });

  it("places a board that starts away from zero, and a line that leaves the boxes", () => {
    const { doc } = board(note("", { x: 1000, y: 3000, w: 100, h: 100 }));
    addItem(doc, { kind: "connector", fromX: 1000, fromY: 3000, toX: 1200, toY: 3400, stroke: "#d62828" } as unknown as NewItem);
    const { sketch } = digestOf(doc);
    expect([sketch.w, sketch.h]).toEqual([200, 400]);
    expect(sketch.marks).toEqual([["box", 0, 0, 100, 100, "#ffd166"], ["line", 0, 0, 200, 400, "#d62828"]]);
  });

  it("a full board gives up its lines before its boxes", () => {
    const { doc } = board(...Array.from({ length: MAX_MARKS }, (_, i) => note("", { x: i * 60, w: 40, h: 40 })));
    addItem(doc, { kind: "connector", fromX: 0, fromY: 0, toX: 9000, toY: 9000 } as unknown as NewItem);
    expect(digestOf(doc).sketch.marks.every(([kind]) => kind === "box")).toBe(true);
  });

  it("cuts the words of one object", () => {
    const row = `${"word ".repeat(300)}\n`;
    const { doc } = board({ ...size, kind: "table", cells: row + row } as unknown as NewItem);
    expect(digestOf(doc).words).toHaveLength(2000);
  });
});
