import { beforeEach, describe, expect, it } from "vitest";
import { addFacts, addItem, updateItems, type BoxItem, type ConnectorItem } from "board-model";
import { createHarness, type Harness } from "./editor-harness.ts";
import { overlaps } from "./geometry.ts";
import { mapLayout, nextSide, rootOf } from "./mind-map.ts";
import { allTemplates } from "./templates.ts";

let h: Harness;
const add = (id: string, x: number, y: number, extra: object = {}) => addItem(h.doc, { kind: "shape", id, x, y, w: 100, h: 60, text: id, ...extra });
const join = (from: string, to: string, extra: object = {}) => addItem(h.doc, { kind: "connector", from, to, fromX: 0, fromY: 0, toX: 0, toY: 0, ...extra });
const lines = () => h.items().filter((item) => item.kind === "connector");
const boxes = () => h.items().filter((item): item is BoxItem => item.kind !== "connector");
const place = (id: string): [number, number] => {
  const { x, y } = h.item(id);
  return [x, y];
};
const now = () => h.selected()[0]!;
const write = (key: string, text = "words", keys: object = {}) => {
  h.textarea()!.value = text;
  h.textarea()!.fire("keydown", { key, ...keys });
};
const covered = () => boxes().filter((a) => boxes().some((b) => a !== b && overlaps(a, b)));

beforeEach(() => {
  h = createHarness();
  add("a", 0, 0);
});

describe("0000154 REQ-001: branches from the keyboard", () => {
  it("AC-1: Tab adds a branch and writes in it, and Alt and Enter add one beside it", () => {
    h.editor.openText("a");
    write("Tab", "Idea");
    const one = now();
    expect([(h.item("a") as { text: string }).text, place(one), h.editor.isWriting]).toEqual(["Idea", [180, 0], true]);
    expect(lines()).toMatchObject([{ from: "a", fromSide: "right", to: one, toSide: "left", route: "curved", endHead: "none" }]);
    write("Enter", "One", { altKey: true });
    const two = now();
    expect([place("a"), place(one), place(two)]).toEqual([[0, 0], [180, -42], [180, 42]]);
    write("Tab", "Two");
    const deep = now();
    write("Enter", "Deep", { altKey: true });
    expect([place(one), place(two), place(deep), place(now())]).toEqual([[180, -84], [180, 42], [360, 0], [360, 84]]);
    expect(place("a")).toEqual([0, 0]);
    h.editor.undo();
    h.editor.undo();
    expect([boxes().length, place(two)]).toEqual([4, [180, 42]]);
  });

  it("AC-1: Enter alone ends the writing, and Shift and Tab leave the board", () => {
    h.editor.openText("a");
    write("Tab", "a", { shiftKey: true });
    expect(h.editor.isWriting).toBe(true);
    write("Enter", "a");
    expect([h.editor.isWriting, boxes().length]).toEqual([false, 1]);
    h.editor.openText("a");
    write("Enter", "a", { altKey: true });
    expect([h.editor.isWriting, boxes().length]).toEqual([false, 1]);
  });

  it("AC-1: a frame grows no branch, and a branch of a task starts afresh", () => {
    addItem(h.doc, { kind: "frame", id: "f", x: 0, y: 400, w: 400, h: 300 });
    h.editor.openText("f");
    write("Tab", "Name");
    expect(h.editor.isWriting).toBe(true);
    write("Enter", "Name");
    addItem(h.doc, { kind: "card", id: "c", x: 1000, y: 0, w: 200, h: 100, person: "Ada", due: "2027-01-02" });
    h.editor.openText("c");
    write("Tab", "Task");
    expect(h.item(now())).toMatchObject({ kind: "card", person: "", due: "", x: 1280 });
  });

  it("AC-2: the fifth branch of a middle goes left, and branches keep going outwards", () => {
    h.editor.openText("a");
    write("Tab");
    for (let i = 0; i < 3; i++) {
      h.editor.openText("a");
      write("Tab");
    }
    expect(lines().every((line) => line.fromSide === "right")).toBe(true);
    h.editor.openText("a");
    write("Tab");
    const left = now();
    expect(place(left)).toEqual([-180, 0]);
    write("Tab");
    expect(place(now())).toEqual([-360, 0]);
    expect(covered()).toEqual([]);
    expect([nextSide(["bottom", "bottom"], undefined), nextSide(["right", "right", "right", "right", "left", "left", "left", "left"], undefined), nextSide(["bottom", "right"], undefined)]).toEqual(["bottom", "right", "right"]);
  });

  it("AC-2: a branch takes the look of its siblings, and grows down where they do", () => {
    add("b", 0, 140, { fill: "#d62828" });
    join("a", "b", { stroke: "#d62828", route: "straight" });
    h.editor.openText("a");
    write("Tab");
    expect(h.item(now())).toMatchObject({ x: 62, y: 140, fill: "#d62828" });
    expect(place("b")).toEqual([-62, 140]);
    expect(lines()[1]).toMatchObject({ fromSide: "bottom", toSide: "top", stroke: "#d62828", route: "straight" });
    write("Tab");
    expect(place(now())).toEqual([62, 280]);
    h.editor.openText("b");
    write("Enter", "b", { altKey: true });
    expect([place("b")[0], place(now())[0]]).toEqual([-124, 0]);
  });

  it("AC-3: boxes that a person placed by hand stay, and the branch steps aside", () => {
    add("b", 300, 200);
    join("a", "b");
    add("wall", 180, 284);
    h.editor.openText("a");
    write("Tab");
    expect([place("a"), place("b"), place("wall")]).toEqual([[0, 0], [300, 200], [180, 284]]);
    expect(covered()).toEqual([]);
    const locked = createHarness();
    addItem(locked.doc, { kind: "shape", id: "a", x: 0, y: 0, w: 100, h: 60 });
    addItem(locked.doc, { kind: "shape", id: "b", x: 180, y: 0, w: 100, h: 60, locked: true });
    addItem(locked.doc, { kind: "connector", from: "a", to: "b", fromX: 0, fromY: 0, toX: 0, toY: 0 });
    locked.editor.openText("a");
    locked.textarea()!.fire("keydown", { key: "Tab" });
    expect(locked.item("b")).toMatchObject({ x: 180, y: 0 });
  });

  it("AC-3: a circle of links gets a branch and moves nothing", () => {
    add("b", 180, 0);
    join("a", "b");
    join("b", "a");
    h.editor.openText("a");
    write("Tab");
    expect([place("a"), place("b"), boxes().length]).toEqual([[0, 0], [180, 0], 3]);
  });

  it("AC-2: the board follows a branch past the edge of the window", () => {
    add("far", 5000, 0);
    const before = h.camera();
    h.editor.openText("far");
    write("Tab");
    expect(h.camera()).not.toEqual(before);
    expect(overlaps(h.editor.view, h.item(now()) as BoxItem)).toBe(true);
  });

  it("AC-2: the mind map template starts in order", () => {
    const items = allTemplates().find(({ id }) => id === "mind-map")!.build();
    const nodes = items.filter((item) => item.kind === "shape") as unknown as BoxItem[];
    const links = items.filter((item) => item.kind === "connector") as unknown as ConnectorItem[];
    const { places } = mapLayout(nodes, links, "main");
    expect(nodes.map(({ id, x, y }) => [id, x, y])).toEqual(nodes.map(({ id }) => [id, places.get(id)!.x, places.get(id)!.y]));
  });
});

describe("0000154 REQ-002: a layout with one press", () => {
  const chain = () => {
    add("b", 10, 20);
    add("c", 20, 10);
    add("loose", 40, 40);
    join("a", "b");
    join("a", "c", { locked: true });
  };

  it("AC-1: lays out everything that is joined to one box, as one step", () => {
    chain();
    h.editor.select(["b"]);
    expect(h.editor.linkedBoxes().map(({ id }) => id).sort()).toEqual(["a", "b", "c"]);
    h.editor.layOut("down");
    expect([place("a"), place("b"), place("c"), place("loose")]).toEqual([[74, 0], [0, 144], [148, 144], [40, 40]]);
    expect(lines().map(({ fromSide, toSide }) => [fromSide, toSide])).toEqual([["bottom", "top"], ["auto", "auto"]]);
    h.editor.undo();
    expect([place("b"), lines()[0]?.fromSide]).toEqual([[10, 20], "auto"]);
    h.editor.layOut("right");
    expect(place("a")[0]).toBeLessThan(place("b")[0]);
    expect(place("c")[1]).toBeLessThan(place("b")[1]);
  });

  it("AC-1: with several chosen boxes, only those that connectors join move", () => {
    chain();
    h.editor.select(["a", "b", "loose"]);
    expect(h.editor.linkedBoxes().map(({ id }) => id).sort()).toEqual(["a", "b"]);
    h.editor.layOut("down");
    expect([place("c"), place("loose")]).toEqual([[20, 10], [40, 40]]);
    h.editor.select(["loose"]);
    expect(h.editor.linkedBoxes()).toEqual([]);
    h.editor.layOut("map");
    h.editor.select([]);
    expect(h.editor.linkedBoxes()).toEqual([]);
  });

  it("AC-2: a mind map keeps its middle, and shares many branches between the sides", () => {
    for (let i = 0; i < 6; i++) {
      add(`n${i}`, i * 5, 200 + i);
      if (i % 2) join("a", `n${i}`);
      else join(`n${i}`, "a");
    }
    addItem(h.doc, { kind: "stamp", id: "s", stamp: "👍", x: -2, y: 201, w: 8, h: 8 });
    h.editor.select(["a"]);
    h.editor.layOut("map");
    expect(place("a")).toEqual([0, 0]);
    expect(boxes().filter(({ kind }) => kind === "shape").map(({ x }) => x)).toEqual([0, 180, 180, 180, -180, -180, -180]);
    expect(covered().filter(({ kind }) => kind === "shape").length).toBeLessThanOrEqual(1);
    expect(h.item("s")).toMatchObject({ x: 178, y: (place("n0")[1]) + 1 });
    expect(lines().map(({ fromSide }) => fromSide)).toEqual(["left", "right", "left", "left", "right", "left"]);
    const before = boxes().map(({ x, y }) => [x, y]);
    h.editor.layOut("map");
    expect(boxes().map(({ x, y }) => [x, y])).toEqual(before);
  });

  it("AC-2: two groups become two maps, and a link across a map finds its own way", () => {
    add("b", 0, 200);
    add("c", 50, 200);
    join("a", "b");
    join("a", "c");
    join("b", "c", { fromSide: "top" });
    add("x", 900, 0);
    add("y", 900, 100);
    join("x", "y");
    h.editor.select(["a", "b", "c", "x", "y"]);
    h.editor.layOut("map");
    expect([place("a"), place("x"), place("y")]).toEqual([[0, 0], [900, 0], [1080, 0]]);
    expect(lines()[2]).toMatchObject({ fromSide: "auto", toSide: "auto" });
  });

  it("AC-2: the middle is the box that no link leads to, the chosen one, or the one with the most links", () => {
    const joint = (from: string, to: string) => ({ from, to });
    expect(rootOf(["a", "b"], [joint("b", "a")])).toBe("b");
    expect(rootOf(["a", "b", "c"], [joint("a", "c"), joint("b", "c")], "a")).toBe("a");
    expect(rootOf(["a", "b", "c"], [joint("a", "c"), joint("b", "c")])).toBe("c");
    expect(rootOf([], [])).toBeUndefined();
  });

  it("AC-1: a frame takes along what lies in it", () => {
    addItem(h.doc, { kind: "frame", id: "f", x: 500, y: 0, w: 300, h: 300 });
    addItem(h.doc, { kind: "note", id: "n", x: 510, y: 10 });
    join("a", "f");
    h.editor.select(["a"]);
    h.editor.layOut("down");
    const [x, y] = place("f");
    expect(place("n")).toEqual([x + 10, y + 10]);
  });

  it("AC-1: a diagram past the limit still gets its places", () => {
    const names = Array.from({ length: 201 }, (_, i) => `n${i}`);
    // One step, since a step for each object takes seconds on a busy computer.
    const ids = addFacts(h.doc, [
      ...["top", ...names].map((id, i) => ({ kind: "shape", id, x: i, y: 1000, w: 100, h: 60 })),
      ...names.map((to) => ({ kind: "connector", from: "top", to })),
    ]);
    h.editor.select([ids[0] as string]);
    h.editor.layOut("down");
    expect([covered(), lines()[0]?.fromSide]).toEqual([[], "auto"]);
  });
});

describe("0000154 REQ-003: notes in order with one press", () => {
  const note = (id: string, x: number, extra: object) => addItem(h.doc, { kind: "note", id, x, y: 500, w: 100, h: 100, ...extra });
  const order = (...ids: string[]) => ids.map((id) => place(id));

  beforeEach(() => {
    note("p", 0, { colour: "#ffd6e0", tags: "", author: "Bo" });
    note("q", 10, { colour: "#fff3b0", tags: "later", author: "" });
    note("r", 20, { colour: "#ffd6e0", tags: "early", author: "Ada" });
    h.editor.select(["a", "p", "q", "r"]);
  });

  it("AC-1: puts notes of one colour, tag, or writer together, those with none last", () => {
    h.editor.sort("colour");
    expect(order("p", "r", "q", "a")).toEqual([[0, 500], [0, 624], [172, 500], [0, 0]]);
    h.editor.undo();
    h.editor.sort("tag");
    expect(order("r", "q", "p")).toEqual([[0, 500], [172, 500], [344, 500]]);
    h.editor.undo();
    h.editor.sort("writer");
    expect(order("r", "p", "q")).toEqual([[0, 500], [172, 500], [344, 500]]);
  });

  it("AC-1: a large group takes more columns", () => {
    for (let i = 0; i < 8; i++) note(`m${i}`, 100 + i, { colour: "#b5d6ff" });
    h.editor.select(Array.from({ length: 8 }, (_, i) => `m${i}`));
    h.editor.sort("colour");
    expect(order("m0", "m1", "m2")).toEqual([[100, 500], [224, 500], [100, 624]]);
  });

  it("AC-2: the most votes come first", () => {
    h.editor.votes = new Map([["q", 1], ["r", 3]]);
    h.editor.sort("votes");
    expect(order("r", "q", "p")).toEqual([[0, 500], [124, 500], [0, 624]]);
    h.editor.select([]);
    h.editor.sort("votes");
    expect(place("r")).toEqual([0, 500]);
    updateItems(h.doc, new Map([["p", { locked: true }]]));
    h.editor.select(["p"]);
    h.editor.sort("colour");
    expect(place("p")).toEqual([0, 624]);
  });
});
