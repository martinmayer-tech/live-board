import { beforeEach, describe, expect, it } from "vitest";
import { addItem, updateItems, type ConnectorItem } from "board-model";
import { createHarness, type Harness } from "./editor-harness.ts";

let h: Harness;
const add = (id: string, x: number, y: number, extra: object = {}) => addItem(h.doc, { kind: "shape", id, x, y, w: 100, h: 60, ...extra });
const lines = () => h.items().filter((item): item is ConnectorItem => item.kind === "connector");
const press = (x: number, y: number) => ({ pointerId: 1, button: 0, clientX: x, clientY: y }) as PointerEvent;
const go = (x: number, y: number) => h.editor.pointerMove(press(x, y), { x, y });
const up = () => h.editor.pointerUp(press(0, 0));

beforeEach(() => {
  h = createHarness();
  add("a", 0, 0);
  add("b", 300, 0);
});

describe("drawing connectors (ADR-0114)", () => {
  it("joins two objects with the tool, as one undo step", () => {
    h.key("l");
    h.drag([[60, 40], [200, 30], [320, 40]]);
    expect(lines()).toMatchObject([{ from: "a", fromSide: "auto", to: "b", toSide: "auto", startX: 100, startY: 30, endX: 300, endY: 30 }]);
    expect(h.selected()).toEqual([lines()[0]!.id]);
    expect(h.editor.state.get().tool).toEqual({ name: "select" });
    h.editor.undo();
    expect(lines()).toEqual([]);
  });

  it("marks the object under the pointer, and pins a side near its middle", () => {
    h.key("l");
    h.editor.pointerDown(press(60, 40), { x: 60, y: 40 });
    go(350, 55);
    expect(h.helpers().box).toMatchObject({ id: "b" });
    expect(lines()).toMatchObject([{ to: "b", toSide: "bottom" }]);
    go(350, 200);
    expect(h.helpers().box).toBeNull();
    up();
    expect(lines()).toMatchObject([{ to: "", toX: 350, toY: 200 }]);
  });

  it("joins from a point beside the edge, and adds nothing on a click", () => {
    h.key("l");
    h.drag([[110, 30], [600, 300]]);
    expect(lines()).toMatchObject([{ from: "a", fromSide: "right" }]);
    h.key("l");
    h.drag([[400, 400]]);
    expect(lines()).toHaveLength(1);
  });

  it("never joins an object to itself", () => {
    h.key("l");
    h.drag([[60, 40], [20, 20]]);
    expect(lines()).toMatchObject([{ from: "a", to: "" }]);
  });

  it("moves an end to another object, and off it", () => {
    addItem(h.doc, { kind: "connector", id: "c", from: "a", to: "b", fromX: 0, fromY: 0, toX: 0, toY: 0 });
    add("d", 300, 300);
    h.editor.select(["c"]);
    h.editor.moveEnd(press(300, 30), "to");
    go(350, 330);
    up();
    expect(h.item("c")).toMatchObject({ from: "a", to: "d" });
    h.editor.moveEnd(press(0, 0), "from");
    go(600, 100);
    up();
    expect(h.item("c")).toMatchObject({ from: "", startX: 600, startY: 100 });
    h.editor.undo();
    expect(h.item("c")).toMatchObject({ from: "a", to: "d" });
  });

  it("joins the selection in reading order", () => {
    add("d", 0, 200);
    h.editor.select(["d", "b", "a"]);
    h.editor.connect();
    expect(lines().map(({ from, to }) => [from, to])).toEqual([["a", "b"], ["b", "d"]]);
    h.editor.undo();
    expect(lines()).toHaveLength(0);
  });
});

describe("growing a diagram", () => {
  it("adds a joined copy with a click on a dot, and writes in it", () => {
    updateItems(h.doc, new Map([["a", { text: "one", fill: "#d62828" }]]));
    h.editor.select(["a"]);
    h.editor.linkFrom(press(128, 30), "bottom");
    up();
    const copy = h.selected()[0]!;
    expect(h.item(copy)).toMatchObject({ x: 0, y: 140, w: 100, h: 60, text: "", fill: "#d62828" });
    expect(lines()).toMatchObject([{ from: "a", fromSide: "bottom", to: copy, toSide: "auto" }]);
    expect(h.editor.isWriting).toBe(true);
  });

  it("draws from a dot with a drag", () => {
    h.editor.select(["a"]);
    h.editor.linkFrom(press(128, 30), "right");
    go(350, 35);
    up();
    expect(lines()).toMatchObject([{ from: "a", fromSide: "right", to: "b" }]);
    expect(h.items()).toHaveLength(3);
  });

  it("steps aside for what is in the way", () => {
    add("wall", 180, 0);
    h.editor.select(["a"]);
    h.key("ArrowRight", { ctrlKey: true });
    expect(h.item(h.selected()[0]!)).toMatchObject({ x: 180, y: 84 });
  });

  it.each([["ArrowLeft", -180, 0], ["ArrowUp", 0, -140], ["ArrowDown", 0, 140]])("grows with Control and %s", (key, x, y) => {
    h.editor.select(["a"]);
    h.key(key, { ctrlKey: true });
    expect(h.item(h.selected()[0]!)).toMatchObject({ x, y });
  });

  it("needs one object that isn't a connector", () => {
    addItem(h.doc, { kind: "connector", id: "c", fromX: 0, fromY: 0, toX: 9, toY: 9 });
    for (const ids of [[], ["a", "b"], ["c"]]) {
      h.editor.select(ids);
      h.editor.grow("right");
    }
    expect(h.items()).toHaveLength(3);
  });
});

describe("connectors among other items", () => {
  beforeEach(() => {
    addItem(h.doc, { kind: "connector", id: "c", from: "a", to: "", fromX: 0, fromY: 0, toX: 200, toY: 200, route: "straight" });
  });

  it("follows its object in a drag, and moves only its loose end", () => {
    h.drag([[50, 40], [50, 240]], { ctrlKey: true });
    expect(h.item("a")).toMatchObject({ y: 200 });
    expect(h.item("c")).toMatchObject({ startX: 100, startY: 230, toX: 200, toY: 200 });
    h.editor.select(["c"]);
    h.key("ArrowDown");
    expect(h.item("c")).toMatchObject({ startY: 230, toY: 201 });
  });

  it("scales a loose end with a resize", () => {
    h.editor.select(["a", "c"]);
    h.editor.resize(press(100, 60), "se", { x: 100, y: 60 });
    go(200, 120);
    up();
    expect(h.item("c")).toMatchObject({ toX: 400, toY: 400, startX: 100, startY: 120 });
  });

  it("stays put when the selection lines up", () => {
    add("d", 50, 300);
    h.editor.select(["a", "c", "d"]);
    h.editor.align("left");
    expect(h.item("c")).toMatchObject({ toX: 200, toY: 200 });
    expect(h.item("d")).toMatchObject({ x: 0 });
  });

  it("gives the board the keyboard after a pointer click on a bar only", () => {
    let focused = 0;
    (h.editor as unknown as { focus: () => void }).focus = () => focused++;
    h.editor.focusAfterPointer({ detail: 0 });
    expect(focused).toBe(0);
    h.editor.focusAfterPointer({ detail: 1 });
    expect(focused).toBe(1);
  });
});
