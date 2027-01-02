import { addItem, bendsOf, type ConnectorItem } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectorDrawing, hopOver } from "./connector-line.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { itemSvg } from "./item-svg.ts";
import { withBentLines } from "./item-shape.ts";

vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
vi.mock("./item-text.ts", async (original) => ({ ...(await original<object>()), measureText: (text: string) => text.length * 8 }));
vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 800 });
const { StyleBar } = await import("./StyleBar.tsx");

let h: Harness;
let clock = 0;
const press = (x: number, y: number, keys: object = {}) => ({ pointerId: 1, button: 0, clientX: x, clientY: y, timeStamp: (clock += 1000), ...keys }) as PointerEvent;
const go = (x: number, y: number, keys: object = { ctrlKey: true }) => h.editor.pointerMove(press(x, y, keys), { x, y });
const up = () => h.editor.pointerUp(press(0, 0));
const line = (id = "l") => h.item(id) as ConnectorItem;
const add = (id: string, more: object = {}) => addItem(h.doc, { kind: "connector", id, fromX: 0, fromY: 100, toX: 400, toY: 100, route: "straight", ...more } as never);

beforeEach(() => {
  h = createHarness();
});

describe("req-001-shaped-lines: a person bends a line (ADR-0151)", () => {
  it("AC-1: a drag from the middle adds a bend, a drag of it moves it, and each is one undo step", () => {
    add("l");
    h.editor.select(["l"]);
    h.editor.moveBend(press(200, 100), 0, true);
    go(201, 101);
    expect(line().bends).toBe("");
    go(210, 40);
    go(220, 30);
    up();
    expect(line().bends).toBe("220,30");
    h.editor.moveBend(press(220, 30), 0, false);
    go(250, 220);
    up();
    expect(line().bends).toBe("250,220");
    h.editor.moveBend(press(325, 160), 1, true);
    go(330, 20);
    up();
    expect(line().bends).toBe("250,220 330,20");
    h.editor.undo();
    h.editor.undo();
    expect(line().bends).toBe("220,30");
  });

  it("AC-1: a bend lines up with its neighbours, and goes back into a straight line", () => {
    add("l", { bends: "200,200" });
    h.editor.select(["l"]);
    h.editor.moveBend(press(200, 200), 0, false);
    go(300, 104, {});
    expect(line().bends).toBe("300,100");
    up();
    expect(line().bends).toBe("");
    // Ctrl lets a bend lie anywhere, and a place by the line takes it out all the same.
    h.editor.moveBend(press(200, 100), 0, true);
    go(200, 110);
    up();
    expect(line().bends).toBe("200,110");
  });

  it("AC-1: a second press on a bend takes it out, and a slow one does not", () => {
    add("l", { bends: "200,200 300,300" });
    h.editor.select(["l"]);
    const at = (timeStamp: number, index = 0) => {
      h.editor.moveBend(press(200, 200, { timeStamp }), index, false);
      up();
    };
    at(1000);
    at(2000);
    at(2300, 1);
    expect(line().bends).toBe("200,200 300,300");
    at(2500, 1);
    expect(line().bends).toBe("200,200");
  });

  it("AC-1: a locked line and a full one take no bend", () => {
    const full = Array.from({ length: 20 }, (_, i) => `${i * 10},300`).join(" ");
    add("l", { bends: full });
    h.editor.select(["l"]);
    h.editor.moveBend(press(0, 0), 0, true);
    go(50, 50);
    up();
    expect(line().bends).toBe(full);
    add("k", { locked: true });
    h.editor.select(["k"]);
    h.editor.moveBend(press(0, 0), 0, true);
    go(50, 50);
    up();
    expect(line("k").bends).toBe("");
  });

  it("AC-3: bends go along with both objects of a line, and stay when one moves", () => {
    for (const [id, x] of [["a", 0], ["b", 400]] as const) addItem(h.doc, { kind: "shape", id, x, y: 0, w: 100, h: 60 });
    add("l", { from: "a", to: "b", bends: "250,200" });
    h.editor.select(["a", "b"]);
    h.drag([[50, 30], [60, 90], [90, 130]], { ctrlKey: true });
    expect([h.item("a").x, h.item("a").y, bendsOf(line().bends)]).toEqual([40, 100, [{ x: 290, y: 300 }]]);
    h.editor.select(["a"]);
    h.drag([[90, 130], [90, 200], [90, 230]], { ctrlKey: true });
    expect([h.item("a").y, line().bends]).toEqual([200, "290,300"]);
    const chosen = [h.item("a"), h.item("b")];
    expect(withBentLines(h.items(), chosen).map(({ id }) => id)).toEqual(["a", "b", "l"]);
    expect(withBentLines(h.items(), h.items())).toHaveLength(3);
  });

  it("AC-2: the ends panel asks for jumps and takes the bends out", () => {
    add("l", { bends: "200,200" });
    add("m", { fromX: 100, fromY: 0, toX: 100, toY: 300 });
    h.editor.select(["l"]);
    const bar = mount(createElement(StyleBar, { editor: h.editor } as never));
    bar.click("style-ends");
    bar.click("jumps");
    expect(line().jumps).toBe(true);
    expect(line().hops).not.toBe("");
    bar.click("jumps");
    bar.click("no-bends");
    expect([line().jumps, line().bends, bar.has("no-bends")]).toEqual([false, "", false]);
  });
});

describe("req-001-shaped-lines: a line draws its jumps", () => {
  const flat = [{ x: 0, y: 0 }, { x: 100, y: 0 }];

  it("AC-2: an arch goes up over the line that it crosses, whichever way the line runs", () => {
    expect(hopOver(flat, [])).toEqual(flat);
    for (const way of [flat, [...flat].reverse()]) {
      const drawn = hopOver(way, [{ x: 50, y: 0 }]);
      expect([drawn[0], drawn.at(-1)]).toEqual([way[0], way[1]]);
      expect(Math.min(...drawn.map(({ y }) => y))).toBeCloseTo(-7);
      expect(Math.max(...drawn.map(({ y }) => y))).toBeCloseTo(0);
      expect(drawn.filter(({ x }) => x < 42 || x > 58)).toHaveLength(2);
    }
  });

  it("AC-2: an arch on a line that runs up or down goes to the right", () => {
    for (const way of [[{ x: 0, y: 0 }, { x: 0, y: 90 }], [{ x: 0, y: 90 }, { x: 0, y: 0 }]]) expect(Math.max(...hopOver(way, [{ x: 0, y: 40 }]).map(({ x }) => x))).toBeCloseTo(7);
  });

  it("AC-2: two arches never run into each other, and none stands on an end or off the line", () => {
    const one = hopOver(flat, [{ x: 50, y: 0 }]).length;
    expect(hopOver(flat, [{ x: 50, y: 0 }, { x: 55, y: 0 }])).toHaveLength(one);
    expect(hopOver(flat, [{ x: 70, y: 0 }, { x: 30, y: 0 }]).length).toBeGreaterThan(one);
    for (const off of [{ x: 3, y: 0 }, { x: 98, y: 0 }, { x: 50, y: 30 }]) expect(hopOver(flat, [off])).toEqual(flat);
    const bent = hopOver([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }], [{ x: 50, y: 25 }]);
    expect(bent.slice(0, 2)).toEqual([{ x: 0, y: 0 }, { x: 50, y: 0 }]);
  });

  it("AC-2: the board and its files draw the jump, and a hollow head has the colour of the board", () => {
    add("under", { fromX: 200, fromY: 0, toX: 200, toY: 200 });
    add("l", { jumps: true, z: 5, startHead: "hollowDiamond", endHead: "hollowTriangle" });
    const { line: drawn, heads } = connectorDrawing(line());
    expect(Math.min(...drawn.map(({ y }) => y))).toBeCloseTo(93);
    expect(heads.map(({ closed, hollow, points }) => [closed, hollow, points.length])).toEqual([[true, true, 4], [true, true, 3]]);
    // The line stops where a head begins, or it would show through.
    expect([drawn[0]!.x > 0, drawn.at(-1)!.x < 400]).toEqual([true, true]);
    const nodes = itemSvg(line(), (text) => text.length);
    const fills = JSON.stringify(nodes).match(/"fill":"#[\da-f]{6}"/g);
    expect(fills).toHaveLength(2);
    expect(JSON.stringify(nodes)).toContain("polygon");
  });
});
