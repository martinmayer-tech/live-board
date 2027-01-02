import { beforeEach, describe, expect, it } from "vitest";
import { STAMPS, addItem, encodeInk, type ElementOf } from "board-model";
import { createHarness, type Harness } from "./editor-harness.ts";
import { STAMP_LABELS } from "./StampPanel.tsx";
import { drawnInk, simplifyLine, smoothLine } from "./ink-line.ts";
import { hitItem, itemsIn } from "./item-shape.ts";

let h: Harness;
const ink = () => h.items().filter((item): item is ElementOf<"ink"> => item.kind === "ink");
const stroke = (id: string, points: [number, number][], extra: object = {}) =>
  addItem(h.doc, { kind: "ink", id, ...encodeInk(points.map(([x, y]) => ({ x, y }))), ...extra });

beforeEach(() => {
  h = createHarness();
});

describe("lines by hand (ADR-0116)", () => {
  const at = (...points: [number, number][]) => points.map(([x, y]) => ({ x, y }));

  it("drops the points that a straight line covers", () => {
    expect(simplifyLine(at([0, 0], [10, 0.4], [20, 0], [20, 10], [20, 20]), 0.6)).toEqual(at([0, 0], [20, 0], [20, 20]));
    expect(simplifyLine(at([0, 0], [10, 0.7], [20, 0]), 0.6)).toHaveLength(3);
    expect(simplifyLine(at([5, 5]), 1)).toEqual(at([5, 5]));
    const wave = Array.from({ length: 200 }, (_, i) => ({ x: i, y: 40 * Math.sin(i / 15) }));
    expect(simplifyLine(wave, 0.6).length).toBeLessThan(40);
  });

  it("rounds bends, and keeps the ends", () => {
    const line = smoothLine(at([0, 0], [100, 0], [100, 100]));
    expect([line[0], line[1], line.at(-2), line.at(-1)]).toEqual(at([0, 0], [50, 0], [100, 50], [100, 100]));
    expect(line[3]).toEqual({ x: 87.5, y: 12.5 });
    expect(smoothLine(at([0, 0], [9, 9]))).toEqual(at([0, 0], [9, 9]));
  });

  it("remembers the line of an item", () => {
    stroke("a", [[0, 0], [50, 50]]);
    expect(drawnInk(ink()[0]!)).toBe(drawnInk(ink()[0]!));
  });
});

describe("the pen", () => {
  it("draws one stroke for each press, and stays in hand", () => {
    h.key("p");
    h.drag([[100, 100], [150, 130], [200, 100]]);
    h.drag([[100, 300], [200, 300]]);
    expect(ink()).toMatchObject([{ x: 100, y: 100, w: 100, h: 30, highlight: false, strokeWidth: 4 }, { y: 300, h: 1 }]);
    expect(h.editor.state.get().tool.name).toBe("pen");
    expect(h.stroke()).toBe(0);
    h.editor.undo();
    expect(ink()).toHaveLength(1);
  });

  it("uses the look of its own tool", () => {
    h.editor.setInk("highlighter", { stroke: "#70e000" });
    h.key("m");
    h.drag([[0, 0], [90, 0]]);
    h.key("p");
    h.drag([[0, 50], [90, 50]]);
    expect(ink().map(({ stroke: colour, highlight, strokeWidth }) => [colour, highlight, strokeWidth])).toEqual([["#70e000", true, 20], ["#1f2328", false, 4]]);
  });

  it("draws a straight line with Shift, and a dot with a click", () => {
    h.key("p");
    h.drag([[0, 0], [40, 90], [100, 50]], { shiftKey: true });
    h.drag([[300, 300]]);
    expect(ink().map(({ points }) => points)).toEqual(["0,0 10000,10000", "0,0"]);
  });

  it("takes every move that one event holds", () => {
    h.key("p");
    const event = (x: number, y: number) => ({ pointerId: 1, button: 0, clientX: x, clientY: y });
    h.editor.pointerDown(event(0, 0) as PointerEvent, { x: 0, y: 0 });
    h.editor.pointerMove({ ...event(100, 0), getCoalescedEvents: () => [event(50, 40), event(100, 0)] } as unknown as PointerEvent, { x: 100, y: 0 });
    expect(h.stroke()).toBeGreaterThan(5);
    h.editor.pointerUp(event(100, 0) as PointerEvent);
    expect(ink()).toMatchObject([{ w: 100, h: 40 }]);
  });
});

describe("the eraser", () => {
  beforeEach(() => {
    stroke("a", [[100, 0], [100, 200]]);
    stroke("b", [[300, 0], [300, 200]]);
    stroke("held", [[200, 0], [200, 200]], { locked: true });
    addItem(h.doc, { kind: "note", id: "n", x: 80, y: 90, w: 100, h: 50 });
    h.key("e");
  });

  it("rubs out each stroke on its way in one step, and leaves the rest", () => {
    h.drag([[50, 100], [400, 100]]);
    expect(h.items().map(({ id }) => id).sort()).toEqual(["held", "n"]);
    h.editor.undo();
    expect(h.items()).toHaveLength(4);
  });

  it("rubs with a click, and only near the line", () => {
    h.drag([[115, 50]]);
    expect(ink()).toHaveLength(3);
    h.drag([[108, 50]]);
    expect(ink().map(({ id }) => id).sort()).toEqual(["b", "held"]);
  });
});

describe("strokes among other items", () => {
  it("takes a press on the line, and not on the empty part of its box", () => {
    stroke("a", [[0, 0], [100, 100]], { strokeWidth: 10 });
    const [item] = ink();
    expect([hitItem(item!, { x: 50, y: 56 }), hitItem(item!, { x: 80, y: 20 })]).toEqual([true, false]);
    expect([itemsIn(h.items(), { x: 60, y: 0, w: 30, h: 30 }), itemsIn(h.items(), { x: 40, y: 40, w: 9, h: 9 })].map((list) => list.length)).toEqual([0, 1]);
    stroke("dot", [[300, 300]]);
    expect(hitItem(h.item("dot"), { x: 301, y: 301 })).toBe(true);
  });

  it("has no text to open or to copy beside itself", () => {
    stroke("a", [[0, 0], [100, 100]]);
    h.editor.select(["a"]);
    h.key("Enter");
    h.editor.grow("right");
    expect(h.editor.isWriting).toBe(false);
    expect(h.items()).toHaveLength(1);
  });
});

describe("stamps (ADR-0116)", () => {
  beforeEach(() => {
    addItem(h.doc, { kind: "note", id: "n", x: 100, y: 100, w: 200, h: 120 });
  });

  it("lands around the pointer, and stays in hand for the next one", () => {
    h.editor.setTool({ name: "stamp", stamp: "🎉" });
    h.drag([[300, 220]]);
    h.drag([[500, 500]]);
    expect(h.items().slice(1)).toMatchObject([{ kind: "stamp", stamp: "🎉", x: 276, y: 196, w: 48, h: 48 }, { x: 476 }]);
    h.editor.undo();
    expect(h.items()).toHaveLength(2);
  });

  it("goes along with the object under its middle, and is deleted with it", () => {
    addItem(h.doc, { kind: "stamp", id: "on", x: 270, y: 150, w: 48, h: 48 });
    addItem(h.doc, { kind: "stamp", id: "off", x: 400, y: 150, w: 48, h: 48 });
    h.editor.select(["n"]);
    h.editor.nudge(10, 0);
    expect([h.item("on").x, h.item("off").x]).toEqual([280, 400]);
    h.editor.select(["on"]);
    h.editor.nudge(-10, 0);
    expect([h.item("n").x, h.item("on").x]).toEqual([110, 270]);
    h.editor.select(["n"]);
    h.editor.deleteSelected();
    expect(h.items().map(({ id }) => id)).toEqual(["off"]);
  });

  it("stays on a frame that goes, as other contents do", () => {
    addItem(h.doc, { kind: "frame", id: "f", x: 400, y: 400, w: 200, h: 200 });
    addItem(h.doc, { kind: "stamp", id: "s", x: 450, y: 450, w: 48, h: 48 });
    h.editor.select(["f"]);
    h.editor.deleteSelected();
    expect(h.items().map(({ id }) => id).sort()).toEqual(["n", "s"]);
  });

  it("has a name for each stamp", () => {
    expect(new Set(Object.values(STAMP_LABELS)).size).toBe(STAMPS.length);
  });
});
