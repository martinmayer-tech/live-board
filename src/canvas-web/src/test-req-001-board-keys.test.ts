import { describe, expect, it, vi } from "vitest";
import { keyCommand, type KeyPress } from "./board-keys.ts";
import { START_STATE, Store } from "./board-state.ts";
import { watchClipboard } from "./clipboard.ts";
import { itemsFromText } from "./paste-text.ts";
import { FONT_SIZES, NOTE_COLOURS, PAINTS, allHave, fillPatch, isDark, sharedValue } from "./style-fields.ts";
import { fitCamera, worldToScreen, zoomTo } from "./camera.ts";

const ctrl = (key: string, shiftKey = false): KeyPress => ({ key, ctrlKey: true, shiftKey });
const shift = (key: string): KeyPress => ({ key, shiftKey: true });

describe("keys on the board (ADR-0113)", () => {
  it.each<[KeyPress, number, unknown]>([
    [ctrl("z"), 0, { do: "undo" }], [ctrl("Z", true), 0, { do: "redo" }], [{ key: "y", metaKey: true }, 0, { do: "redo" }], [ctrl("a"), 0, { do: "selectAll" }],
    [ctrl("d"), 1, { do: "duplicate" }], [ctrl("g"), 2, { do: "group" }], [ctrl("G", true), 2, { do: "ungroup" }], [ctrl("]"), 1, { do: "order", move: "forward" }],
    [ctrl("["), 1, { do: "order", move: "backward" }], [ctrl("c"), 1, null], [ctrl("v"), 0, null], [ctrl("Delete"), 1, null],
    [{ key: "Delete" }, 1, { do: "delete" }], [{ key: "Escape" }, 1, { do: "clear" }], [{ key: "Escape" }, 0, { do: "tool", tool: { name: "select" } }],
    [{ key: "Enter" }, 1, { do: "edit" }], [{ key: "Enter" }, 0, { do: "cycle", by: 1 }], [{ key: "Tab" }, 1, { do: "cycle", by: 1 }], [shift("Tab"), 1, { do: "cycle", by: -1 }],
    [{ key: "Tab" }, 0, null], [{ key: "ArrowLeft" }, 0, null], [{ key: "ArrowLeft" }, 1, { do: "nudge", dx: -1, dy: 0 }], [shift("ArrowDown"), 1, { do: "nudge", dx: 0, dy: 10 }],
    [{ key: "ArrowRight" }, 1, { do: "nudge", dx: 1, dy: 0 }], [{ key: "ArrowUp" }, 1, { do: "nudge", dx: 0, dy: -1 }],
    [{ key: "]" }, 1, { do: "order", move: "front" }], [{ key: "[" }, 1, { do: "order", move: "back" }], [{ key: "]" }, 0, null],
    [{ key: "+" }, 0, { do: "zoomIn" }], [{ key: "=" }, 0, { do: "zoomIn" }], [{ key: "-" }, 0, { do: "zoomOut" }], [{ key: "0" }, 0, { do: "zoomReset" }], [{ key: "1" }, 1, { do: "zoomFit" }],
    [{ key: "V" }, 0, { do: "tool", tool: { name: "select" } }], [{ key: "r" }, 1, { do: "tool", tool: { name: "shape", shape: "rect" } }], [{ key: "n" }, 0, { do: "tool", tool: { name: "note" } }],
    [{ key: "v", altKey: true }, 0, null], [{ key: "q" }, 1, null], [{ key: "F5" }, 1, null],
  ])("%o with %i selected gives %o", (press, selected, command) => {
    expect(keyCommand(press, selected)).toEqual(command);
  });
});

describe("camera moves", () => {
  it("zooms to an exact scale and keeps the middle of the view", () => {
    const view = { w: 800, h: 600 };
    const camera = zoomTo({ x: 100, y: 50, zoom: 2 }, view, 1);
    expect(camera.zoom).toBeCloseTo(1);
    expect(worldToScreen(camera, { x: 300, y: 200 })).toEqual({ x: expect.closeTo(400) as number, y: expect.closeTo(300) as number });
  });

  it("fits a box in the view, never closer than the limit", () => {
    const view = { w: 1000, h: 500 };
    expect(fitCamera({ x: 0, y: 0, w: 1680, h: 100 }, view)).toEqual({ x: -160, y: -450, zoom: 0.5 });
    expect(fitCamera({ x: 0, y: 0, w: 10, h: 10 }, view)).toEqual({ x: -495, y: -245, zoom: 1 });
    expect(fitCamera({ x: 0, y: 0, w: 1e6, h: 0 }, view).zoom).toBe(0.1);
    expect(fitCamera({ x: 0, y: 0, w: 1, h: 1 }, { w: 10, h: 10 }, 80, 99).zoom).toBe(1);
  });
});

describe("the state store", () => {
  it("tells listeners only about a change, until they leave", () => {
    const store = new Store(START_STATE);
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.set({ zoom: 1 });
    expect(listener).not.toHaveBeenCalled();
    store.set({ zoom: 2, canUndo: false });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ ...START_STATE, zoom: 2 });
    stop();
    store.set({ zoom: 3 });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("pasted text", () => {
  it("makes a note of each short line, without its list mark", () => {
    const notes = itemsFromText("- one\r\n* two\n\n3. three\n• four\nfive\n6) six\n");
    expect(notes.map((note) => note.kind === "note" && note.text)).toEqual(["one", "two", "three", "four", "five", "six"]);
    expect(notes.map(({ x, y, z }) => [x, y, z])).toEqual([[0, 0, 0], [216, 0, 1], [432, 0, 2], [648, 0, 3], [864, 0, 4], [0, 136, 5]]);
  });

  it("makes a text block of one line, long lines, or very many lines", () => {
    expect(itemsFromText(" hello ")).toMatchObject([{ kind: "text", text: "hello", h: 26 }]);
    const long = `${"x".repeat(81)}\nshort`;
    expect(itemsFromText(long)).toMatchObject([{ kind: "text", text: long, h: 104 }]);
    expect(itemsFromText(`${"x".repeat(80)}\nshort`)).toHaveLength(2);
    expect(itemsFromText("a\n".repeat(201))).toHaveLength(1);
    expect(itemsFromText("a\n".repeat(200))).toHaveLength(200);
    expect(itemsFromText(" \n ")).toEqual([]);
  });
});

describe("shared fields of a selection", () => {
  it("shows a value only when all agree, and a control only when all have the field", () => {
    const [a, b] = itemsFromText("a\nb") as [never, never];
    expect(sharedValue([a, b], "colour")).toBe("#ffe58a");
    expect(sharedValue([a, b], "text")).toBeUndefined();
    expect(allHave([a, b], "colour")).toBe(true);
    expect(allHave([a, ...(itemsFromText("text") as [never])], "colour")).toBe(false);
    expect(allHave([], "colour")).toBe(false);
  });

  it("keeps letters readable on a fill", () => {
    expect(fillPatch("none")).toEqual({ fill: "none" });
    expect(fillPatch("#1f2328")).toEqual({ fill: "#1f2328", textColour: "#ffffff" });
    expect(fillPatch("#ffe58a")).toEqual({ fill: "#ffe58a", textColour: "#1f2328" });
    expect(isDark("#2f5bd3")).toBe(true);
    expect(NOTE_COLOURS.some(([colour]) => isDark(colour))).toBe(false);
    expect(new Set(PAINTS.map(([, name]) => name)).size).toBe(PAINTS.length);
    expect(FONT_SIZES).toHaveLength(5);
  });
});

describe("the page clipboard", () => {
  const setUp = (works: boolean) => {
    const listeners = new Map<string, (e: unknown) => void>();
    const page = { addEventListener: (name: string, run: never) => listeners.set(name, run), removeEventListener: (name: string) => listeners.delete(name) };
    const editor = { copy: vi.fn(() => works), pasteFrom: vi.fn(() => works), deleteSelected: vi.fn() };
    const stop = watchClipboard(page as never, editor);
    const fire = (name: string, tagName = "CANVAS", clipboardData: unknown = { files: [], getData: () => "" }) => {
      const event = { target: { tagName }, clipboardData, preventDefault: vi.fn() };
      listeners.get(name)?.(event);
      return event.preventDefault.mock.calls.length;
    };
    return { editor, fire, stop, listeners };
  };

  it("copies, cuts, and pastes the board", () => {
    const { editor, fire, stop, listeners } = setUp(true);
    expect([fire("copy"), fire("cut"), fire("paste")]).toEqual([1, 1, 1]);
    expect(editor.copy).toHaveBeenCalledTimes(2);
    expect(editor.deleteSelected).toHaveBeenCalledTimes(1);
    stop();
    expect(listeners.size).toBe(0);
  });

  it("leaves text fields and empty clipboards to the browser", () => {
    const { editor, fire } = setUp(true);
    expect([fire("copy", "INPUT"), fire("paste", "TEXTAREA"), fire("paste", "DIV", null)]).toEqual([0, 0, 0]);
    expect(editor.copy).not.toHaveBeenCalled();
  });

  it("keeps the browser's own copy when nothing is selected", () => {
    const { editor, fire } = setUp(false);
    expect([fire("copy"), fire("cut"), fire("paste")]).toEqual([0, 0, 0]);
    expect(editor.deleteSelected).not.toHaveBeenCalled();
  });
});
