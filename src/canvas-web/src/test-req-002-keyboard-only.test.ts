import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addItem, type BoardItem } from "board-model";
import { TOOL_KEYS, keyCommand, keyHelp } from "./board-keys.ts";
import { describeSelection } from "./describe-items.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
vi.mock("./AppSettings.tsx", () => ({ AppSettings: () => null }));
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { KeyHelp } = await import("./KeyHelp.tsx");

let h: Harness;
beforeEach(() => {
  h = createHarness();
});
const press = (key: string, more: object = {}) => h.editor.keyDown({ key, ...more } as KeyboardEvent);
const only = (): BoardItem => {
  expect(h.items()).toHaveLength(1);
  return h.items()[0] as BoardItem;
};
const middleOf = ({ x, y, w, h }: BoardItem) => [x + w / 2, y + h / 2];

describe("req-002-keyboard-only: people work without a pointer", () => {
  it.each([["n", "note"], ["r", "shape"], ["f", "frame"], ["s", "stamp"]])("AC-1: %s and Enter place a %s in the middle of the view", (key, kind) => {
    press(key);
    expect(press("Enter")).toBe(true);
    const item = only();
    expect(item.kind).toBe(kind);
    const { camera } = h.editor.shown.get();
    const at = middleOf(item).map(Math.round);
    h.editor.insertPicture({ id: "a".repeat(43), w: 10, h: 10 });
    expect(middleOf(h.items().find(({ kind }) => kind === "image") as BoardItem).map(Math.round)).toEqual(at);
    expect(camera.zoom).toBe(1);
  });

  it("AC-1: a part and a comment go to the middle as well, and other tools leave Enter alone", () => {
    const places: unknown[] = [];
    h.editor.onComment = (at, item) => places.push([Math.round(at.x), Math.round(at.y), item?.id]);
    h.editor.setTool({ name: "part", part: "button" });
    press("Enter");
    const count = h.items().length;
    expect(count).toBeGreaterThan(0);
    press("Escape");
    press("c");
    press("Enter");
    expect(places).toHaveLength(1);
    expect(h.editor.state.get().tool.name).toBe("select");
    press("p");
    press("Enter");
    expect(h.items()).toHaveLength(count);
  });

  it("AC-1: Alt and the arrows change the size, within limits", () => {
    const id = addItem(h.doc, { kind: "shape", shape: "rect", x: 0, y: 0, w: 100, h: 30 });
    h.editor.select([id]);
    press("ArrowRight", { altKey: true });
    press("ArrowDown", { altKey: true });
    expect(only()).toMatchObject({ x: 0, y: 0, w: 110, h: 40 });
    for (let i = 0; i < 9; i++) press("ArrowUp", { altKey: true });
    expect(only()).toMatchObject({ w: 110, h: 8 });
    h.editor.undo();
    expect(only().h).toBe(10);
    h.editor.select([]);
    expect(press("ArrowUp", { altKey: true })).toBe(false);
  });

  it("AC-1: a stamp keeps its shape, and a locked object its size", () => {
    const id = addItem(h.doc, { kind: "stamp", stamp: "👍", x: 0, y: 0, w: 40, h: 40 });
    h.editor.select([id]);
    press("ArrowRight", { altKey: true });
    expect(only()).toMatchObject({ w: 50, h: 50 });
    h.editor.lock(true);
    press("ArrowRight", { altKey: true });
    expect(only().w).toBe(50);
  });

  it("AC-2: the list of keys names every tool key, and each key in it works", () => {
    const listed = keyHelp().flatMap(({ keys }) => keys.map(([key]) => key));
    for (const key of Object.keys(TOOL_KEYS)) expect(listed).toContain(key.toUpperCase());
    for (const key of listed.filter((key) => key.length === 1)) expect(keyCommand({ key }, 1)).not.toBeNull();
  });

  it("AC-2: a question mark opens the list, and closing it gives the board the keyboard", () => {
    const page = mount(createElement(KeyHelp, { editor: h.editor }));
    expect(page.has("key-list")).toBe(false);
    expect(press("?")).toBe(true);
    expect(page.has("key-list")).toBe(true);
    const focus = vi.spyOn(h.editor, "focus");
    page.click("Close");
    expect([page.has("key-list"), focus.mock.calls.length]).toEqual([false, 1]);
  });

  it("AC-2: the page says what is selected", () => {
    const a = addItem(h.doc, { kind: "note", x: 0, y: 0, text: "Plan", w: 100, h: 100, colour: "#ffe58a" });
    const b = addItem(h.doc, { kind: "shape", shape: "diamond", x: 300, y: 0, w: 100, h: 100, locked: true });
    const line = addItem(h.doc, { kind: "connector", from: a, to: b, fromX: 0, fromY: 0, toX: 0, toY: 0, text: "then" });
    const loose = addItem(h.doc, { kind: "connector", fromX: 0, fromY: 0, toX: 9, toY: 0 });
    const stamp = addItem(h.doc, { kind: "stamp", stamp: "👍", x: 0, y: 0, w: 40, h: 40 });
    const long = addItem(h.doc, { kind: "text", x: 0, y: 0, w: 100, h: 20, text: "x".repeat(200) });
    const page = mount(createElement(KeyHelp, { editor: h.editor }));
    const said = (...ids: string[]) => {
      h.editor.select(ids);
      return page.text().trim();
    };
    expect(said()).toBe("Nothing selected");
    expect(said(a)).toBe("Sticky note: Plan");
    expect(said(b)).toBe("Diamond. Locked");
    expect(said(line)).toBe("Connector: then. from Sticky note: Plan to Diamond");
    expect(said(loose)).toBe("Connector");
    expect(said(stamp)).toBe("Stamp: 👍");
    expect(said(long)).toBe(`Text: ${"x".repeat(120)}...`);
    expect(said(a, b)).toBe("2 objects selected");
    const picture = { id: "p", kind: "image", alt: "A cat", locked: false } as unknown as BoardItem;
    const ink = { id: "i", kind: "ink", locked: false } as unknown as BoardItem;
    expect([describeSelection([picture], []), describeSelection([ink], [])]).toEqual(["Picture: A cat", "Drawing"]);
  });
});
