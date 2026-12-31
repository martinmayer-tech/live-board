import { addItem, type NewItem } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Peer } from "./cursors.ts";
import { Peers } from "./cursors.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { drawMap, keepMap, MAP_SIZE, mapScale, mapWasOpen, markColour, onBoard } from "./small-map.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const stored = new Map<string, string>();
const storage = { getItem: (name: string) => stored.get(name) ?? null, setItem: (name: string, value: string) => void stored.set(name, value) };
vi.stubGlobal("localStorage", storage);
const { SmallMap } = await import("./SmallMap.tsx");

let h: Harness;
beforeEach(() => {
  h = createHarness();
  stored.clear();
});
const add = (item: Partial<NewItem> & { kind: NewItem["kind"] }) => addItem(h.doc, { x: 0, y: 0, w: 100, h: 100, ...item } as NewItem);

describe("req-002-small-map: where things lie on the map", () => {
  it("AC-1: the map holds every object and the view, at one scale", () => {
    add({ kind: "note", x: -4000, y: 0 });
    add({ kind: "note", x: 3900, y: 1000 });
    const map = mapScale(h.items(), { x: 0, y: -500, w: 800, h: 600 });
    expect(map.scale).toBeCloseTo((MAP_SIZE.w - 16) / 8000);
    const [start, end] = [onBoard(map, { x: 0, y: 0 }), onBoard(map, { x: MAP_SIZE.w, y: MAP_SIZE.h })];
    expect(start.x).toBeLessThan(-4000);
    expect(end.x).toBeGreaterThan(4000);
    expect(start.y).toBeLessThan(-500);
    expect(end.y).toBeGreaterThan(1100);
    expect(onBoard(map, { x: MAP_SIZE.w / 2, y: MAP_SIZE.h / 2 })).toEqual({ x: 0, y: 300 });
  });

  it("AC-1: an empty board shows the view alone", () => {
    const map = mapScale([], { x: 10, y: 20, w: 800, h: 600 });
    expect(onBoard(map, { x: MAP_SIZE.w / 2, y: MAP_SIZE.h / 2 })).toEqual({ x: 410, y: 320 });
  });

  it("AC-1: each object has its own colour, or that of its line", () => {
    add({ kind: "note", colour: "#ff8fa3" });
    add({ kind: "shape", fill: "#112233" });
    add({ kind: "shape", fill: "none", stroke: "#445566" });
    add({ kind: "text", text: "a" });
    expect(h.items().map(markColour)).toEqual(["#ff8fa3", "#112233", "#445566", expect.stringMatching(/^#/)]);
  });

  it("AC-1 and AC-2: draws objects, the pointers of others, and the view last", () => {
    add({ kind: "stamp", w: 10, h: 10 });
    addItem(h.doc, { kind: "connector", fromX: 0, fromY: 0, toX: 100, toY: 50, route: "straight" });
    const calls: string[] = [];
    const note = (name: string) => (...args: number[]) => void calls.push(`${name} ${args.map((n) => Math.round(n * 10) / 10).join()}`);
    const pen = { setTransform: note("scale"), clearRect: note("clear"), fillRect: note("fill"), strokeRect: note("line"), beginPath: () => {}, arc: note("dot"), fill: () => {} };
    const peer = { cursor: { x: 50, y: 50 }, colour: "#d62828" } as Peer;
    drawMap(pen as unknown as CanvasRenderingContext2D, 2, h.items(), { x: 0, y: 0, w: 800, h: 600 }, [peer, { ...peer, cursor: null }], { x: 0, y: 0, scale: 0.1 });
    expect(calls).toEqual(["scale 2,0,0,2,0,0", `clear 0,0,${MAP_SIZE.w},${MAP_SIZE.h}`, "fill 0,0,1.5,1.5", "line 0,0,10,5", "dot 5,5,3,0,6.3", "line 0,0,80,60"]);
  });
});

describe("req-002-small-map: the map on the page", () => {
  const start = () => mount(createElement(SmallMap, { editor: h.editor, peers: new Peers(null) }));

  it("AC-3: the key 3 shows and hides it, and the browser remembers it", () => {
    const view = start();
    expect(view.has("small-map")).toBe(false);
    h.key("3");
    expect(view.has("small-map")).toBe(true);
    expect(mapWasOpen(() => storage)).toBe(true);
    h.key("3");
    expect(view.has("small-map")).toBe(false);
    expect(mapWasOpen(() => storage)).toBe(false);
  });

  it("AC-3: a browser that refuses storage starts without the map", () => {
    const refuse = () => {
      throw new Error("no");
    };
    expect(mapWasOpen(refuse)).toBe(false);
    expect(() => keepMap(refuse, true)).not.toThrow();
  });

  it("AC-2: a press moves the board there, and a drag goes on from the same scale", () => {
    add({ kind: "note", x: 10_000 });
    h.editor.showMap(true);
    const map = start().named("small-map") as Record<string, (e: unknown) => void>;
    const event = (x: number, y: number, button = 0) => ({ button, pointerId: 1, clientX: x + 5, clientY: y + 6, currentTarget: { setPointerCapture: () => {}, getBoundingClientRect: () => ({ left: 5, top: 6 }) } });
    const scale = mapScale(h.items(), h.editor.view);
    const middle = () => ({ x: Math.round(h.editor.view.x + h.editor.view.w / 2), y: Math.round(h.editor.view.y + h.editor.view.h / 2) });
    const before = middle();
    map["onPointerMove"]?.(event(50, 50));
    map["onPointerDown"]?.(event(50, 50, 2));
    expect(middle()).toEqual(before);
    for (const [name, x] of [["onPointerDown", 200], ["onPointerMove", 20]] as const) {
      map[name]?.(event(x, 70));
      const { x: wantX, y: wantY } = onBoard(scale, { x, y: 70 });
      expect(middle()).toEqual({ x: Math.round(wantX), y: Math.round(wantY) });
    }
    const last = middle();
    map["onLostPointerCapture"]?.({});
    map["onPointerMove"]?.(event(100, 70));
    expect(middle()).toEqual(last);
  });
});
