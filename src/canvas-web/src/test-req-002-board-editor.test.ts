import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addItem, itemsToJson, updateItems } from "board-model";
import { createHarness, type Harness } from "./editor-harness.ts";

let h: Harness;
const add = (id: string, x: number, y: number, extra: object = {}) => addItem(h.doc, { kind: "shape", id, x, y, w: 100, h: 60, ...extra });
const place = (id: string) => [h.item(id).x, h.item(id).y];
const size = (id: string) => [h.item(id).x, h.item(id).y, h.item(id).w, h.item(id).h];
const at = (x: number, y: number) => ({ x, y });

beforeEach(() => {
  h = createHarness();
});
afterEach(() => vi.unstubAllGlobals());

describe("selection (ADR-0113)", () => {
  beforeEach(() => {
    add("a", 0, 0);
    add("b", 200, 0);
    add("c", 400, 0);
  });

  it("picks one item, adds and drops others with Shift, and clears on empty board", () => {
    h.drag([[10, 10]]);
    expect(h.selected()).toEqual(["a"]);
    h.drag([[210, 10]], { shiftKey: true });
    expect(h.selected()).toEqual(["a", "b"]);
    h.drag([[10, 10]], { shiftKey: true });
    expect(h.selected()).toEqual(["b"]);
    expect(h.editor.state.get().selectionBox).toEqual({ left: 200, top: 0, width: 100, height: 60 });
    h.drag([[700, 500]]);
    expect(h.selected()).toEqual([]);
    expect(h.editor.state.get().selectionBox).toBeNull();
  });

  it("draws a box with Shift that adds what it touches, and skips locked items", () => {
    updateItems(h.doc, new Map([["b", { locked: true }]]));
    h.editor.select(["c"]);
    h.drag([[350, 100], [150, 20], [50, 50]], { shiftKey: true });
    expect(h.selected()).toEqual(["a", "c"]);
    expect(h.helpers()).toEqual({ lines: 0, box: null });
  });

  it("takes a group whole, and picks one of several on a plain click", () => {
    h.editor.select(["a", "b"]);
    h.editor.group();
    h.editor.select([]);
    h.drag([[210, 10]]);
    expect(h.selected()).toEqual(["a", "b"]);
    h.editor.ungroup();
    h.drag([[210, 10]]);
    expect(h.selected()).toEqual(["b"]);
    h.editor.group();
    expect(h.item("b").group).toBe("");
  });

  it("forgets an item that someone deletes", () => {
    h.editor.select(["a", "b"]);
    h.doc.getMap("elements").delete("a");
    expect(h.selected()).toEqual(["b"]);
  });

  it("keeps the selected list the same while nothing in it changes", () => {
    h.editor.select(["a"]);
    const { selected } = h.editor.state.get();
    updateItems(h.doc, new Map([["b", { x: 210 }]]));
    expect(h.editor.state.get().selected).toBe(selected);
    updateItems(h.doc, new Map([["a", { x: 1 }]]));
    expect(h.editor.state.get().selected).not.toBe(selected);
  });
});

describe("drags", () => {
  it("moves the whole selection as one undo step", () => {
    add("a", 0, 0);
    add("b", 200, 200);
    h.editor.select(["a", "b"]);
    h.drag([[10, 10], [60, 30], [110, 40]]);
    expect([place("a"), place("b")]).toEqual([[100, 30], [300, 230]]);
    expect(h.selected()).toEqual(["a", "b"]);
    h.editor.undo();
    expect([place("a"), place("b")]).toEqual([[0, 0], [200, 200]]);
    h.editor.redo();
    expect(place("a")).toEqual([100, 30]);
  });

  it("ignores a small shake, and never moves a locked item", () => {
    add("a", 0, 0);
    h.drag([[10, 10], [12, 11]]);
    expect(place("a")).toEqual([0, 0]);
    h.editor.lock(true);
    h.drag([[10, 10], [90, 90]]);
    expect(place("a")).toEqual([0, 0]);
    h.editor.deleteSelected();
    expect(h.items()).toHaveLength(1);
    h.editor.lock(false);
    h.editor.deleteSelected();
    expect(h.items()).toHaveLength(0);
  });

  it("snaps to a neighbour, unless Control is down", () => {
    add("a", 0, 0);
    add("b", 300, 200);
    h.drag([[10, 10], [307, 60]]);
    expect(place("a")).toEqual([300, 50]);
    h.drag([[310, 60], [317, 60]], { ctrlKey: true });
    expect(place("a")).toEqual([307, 50]);
  });

  it("leaves a copy behind with Alt", () => {
    add("a", 0, 0);
    h.drag([[10, 10], [10, 210]], { altKey: true });
    expect(h.items()).toHaveLength(2);
    expect(place("a")).toEqual([0, 0]);
    expect(place(h.selected()[0]!)).toEqual([0, 200]);
  });

  it("pans on empty board, with the hand, with Space, and with the other buttons", () => {
    add("a", 0, 0);
    h.drag([[500, 500], [510, 490]]);
    expect(h.camera()).toMatchObject({ x: -10, y: 10 });
    h.drag([[20, 20], [30, 20]], { button: 1 });
    h.drag([[30, 20], [40, 20]], { button: 2 });
    h.key(" ");
    h.drag([[40, 20], [50, 20]]);
    h.editor.keyUp({ key: " " } as KeyboardEvent);
    h.editor.setTool({ name: "hand" });
    h.drag([[50, 20], [60, 20]]);
    expect(h.camera().x).toBe(-50);
    expect(place("a")).toEqual([0, 0]);
    h.drag([[50, 20], [60, 20]], { button: 4 });
    expect(h.camera().x).toBe(-60);
  });

  it("follows one pointer at a time", () => {
    add("a", 0, 0);
    h.editor.pointerDown({ pointerId: 1, button: 0, clientX: 10, clientY: 10 } as PointerEvent, at(10, 10));
    h.editor.pointerDown({ pointerId: 2, button: 0, clientX: 500, clientY: 500 } as PointerEvent, at(500, 500));
    h.editor.pointerMove({ pointerId: 2, clientX: 600, clientY: 600 } as PointerEvent, at(600, 600));
    h.editor.pointerUp({ pointerId: 2 } as PointerEvent);
    expect(h.selected()).toEqual(["a"]);
    h.editor.pointerMove({ pointerId: 1, clientX: 60, clientY: 10 } as PointerEvent, at(60, 10));
    expect(place("a")).toEqual([50, 0]);
  });
});

describe("resizing", () => {
  const resize = (handle: "se" | "e" | "nw", dx: number, dy: number, keys: object = {}) => {
    h.editor.resize({ pointerId: 1 } as PointerEvent, handle, at(0, 0));
    h.editor.pointerMove({ pointerId: 1, ...keys } as PointerEvent, at(dx, dy));
    h.editor.pointerUp({ pointerId: 1 } as PointerEvent);
  };

  it("scales the selection as one, and undoes in one step", () => {
    add("a", 0, 0);
    add("b", 100, 60);
    h.editor.select(["a", "b"]);
    resize("se", 200, 120);
    expect([size("a"), size("b")]).toEqual([[0, 0, 200, 120], [200, 120, 200, 120]]);
    h.editor.undo();
    expect(size("b")).toEqual([100, 60, 100, 60]);
  });

  it("keeps the ratio with Shift, and stops at the smallest size", () => {
    add("a", 0, 0);
    h.editor.select(["a"]);
    resize("se", 100, 0, { shiftKey: true });
    expect(size("a")).toEqual([0, 0, 200, 120]);
    resize("se", -900, -900);
    expect(size("a")).toEqual([0, 0, 8, 8]);
  });

  it("scales the letters of a text block from a corner, and wraps it from a side", () => {
    addItem(h.doc, { kind: "text", id: "t", x: 0, y: 0, w: 100, h: 30, text: "a" });
    h.editor.select(["t"]);
    resize("se", 100, 0);
    expect(h.item("t")).toMatchObject({ w: 200, fontSize: 48, h: 30 });
    resize("e", 50, 0);
    expect(h.item("t")).toMatchObject({ w: 250, fontSize: 48 });
  });

  it("does nothing for a locked item, or during another press", () => {
    add("a", 0, 0, { locked: true });
    h.editor.select(["a"]);
    resize("se", 50, 50);
    expect(size("a")).toEqual([0, 0, 100, 60]);
  });
});

describe("new items", () => {
  it("draws a shape of the dragged size, and goes back to the select tool", () => {
    h.editor.setTool({ name: "shape", shape: "star" });
    h.drag([[300, 300], [200, 250]]);
    expect(h.items()).toMatchObject([{ kind: "shape", shape: "star", x: 200, y: 250, w: 100, h: 50 }]);
    expect(h.editor.state.get().tool).toEqual({ name: "select" });
    expect(h.textarea()).not.toBeNull();
    expect(h.covered()).toBe(h.items()[0]!.id);
  });

  it("makes a square with Shift, in the direction of the drag", () => {
    h.editor.setTool({ name: "shape", shape: "rect" });
    h.drag([[300, 300], [200, 280]], { shiftKey: true });
    expect(h.items()).toMatchObject([{ x: 200, y: 200, w: 100, h: 100 }]);
  });

  it.each([
    ["note", { x: 200, y: 240, w: 200, h: 120 }], ["shape", { x: 220, y: 250, w: 160, h: 100 }], ["text", { x: 300, y: 284, w: 280, h: 32 }],
  ] as const)("places a %s of the usual size on a click", (name, box) => {
    h.editor.setTool(name === "shape" ? { name, shape: "rect" } : { name });
    h.drag([[300, 300]]);
    expect(h.items()).toMatchObject([{ kind: name, ...box }]);
  });

  it("never draws a note under the smallest size", () => {
    h.editor.setTool({ name: "note" });
    h.drag([[300, 300], [310, 305]]);
    expect(h.items()).toMatchObject([{ w: 40, h: 40 }]);
  });

  it("gives the next item the last look", () => {
    add("a", 0, 0);
    h.editor.select(["a"]);
    h.editor.style({ fill: "#d62828" });
    h.editor.setTool({ name: "shape", shape: "rect" });
    h.drag([[300, 300]]);
    expect(h.items().at(-1)).toMatchObject({ fill: "#d62828" });
  });
});

describe("writing", () => {
  it("adds a note on a double-click, and writes into it", () => {
    h.editor.doubleClick(at(50, 60));
    const field = h.textarea()!;
    field.value = "hello";
    field.fire("keydown", { key: "Enter", shiftKey: true });
    expect(h.editor.isWriting).toBe(true);
    field.fire("keydown", { key: "Enter", isComposing: true });
    expect(h.editor.isWriting).toBe(true);
    field.fire("keydown", { key: "Enter" });
    expect(h.items()).toMatchObject([{ kind: "note", x: 50, y: 60, text: "hello" }]);
    expect([h.editor.isWriting, h.textarea()]).toEqual([false, null]);
  });

  it("0000156 REQ-004 AC-1: keeps the words on Escape, which undo takes back, and leaves keys to the textarea", () => {
    add("a", 0, 0, { text: "old" });
    h.editor.doubleClick(at(10, 10));
    h.textarea()!.value = "new";
    expect(h.key("Delete")).toBe(false);
    h.textarea()!.fire("keydown", { key: "Escape" });
    expect([h.editor.isWriting, h.item("a")]).toMatchObject([false, { text: "new" }]);
    h.editor.undo();
    expect(h.item("a")).toMatchObject({ text: "old" });
  });

  it("opens no locked item, and closes when the item goes", () => {
    add("a", 0, 0, { locked: true });
    h.editor.openText("a");
    expect(h.editor.isWriting).toBe(false);
    h.editor.openText("gone");
    h.editor.select(["a"]);
    h.editor.lock(false);
    h.editor.openText("a");
    expect(h.editor.isWriting).toBe(true);
    expect(h.editor.state.get().selectionBox).toBeNull();
    h.doc.getMap("elements").delete("a");
    expect(h.editor.isWriting).toBe(false);
  });

  it("fits a text block to its text, and removes an empty one", () => {
    h.editor.setTool({ name: "text" });
    h.drag([[100, 100]]);
    h.textarea()!.value = "one\ntwo";
    h.textarea()!.fire("blur");
    expect(h.items()).toMatchObject([{ kind: "text", text: "one\ntwo", h: 60 }]);
    h.editor.openText(h.items()[0]!.id);
    h.textarea()!.value = " ";
    h.editor.closeText(true);
    expect(h.items()).toEqual([]);
  });

  it("does nothing on a double-click with another tool", () => {
    h.editor.setTool({ name: "hand" });
    h.editor.doubleClick(at(5, 5));
    expect(h.items()).toEqual([]);
  });
});

describe("commands and keys", () => {
  beforeEach(() => {
    add("a", 0, 0);
    add("b", 250, 100);
    add("c", 700, 300);
  });

  it("arranges the selection", () => {
    h.key("a", { ctrlKey: true });
    expect(h.selected()).toEqual(["a", "b", "c"]);
    h.editor.spread("x");
    expect(place("b")).toEqual([350, 100]);
    h.editor.align("top");
    expect(h.items().map((item) => item.y)).toEqual([0, 0, 0]);
    h.editor.tidy();
    expect(h.items().map((item) => item.x)).toEqual([0, 124, 248]);
    h.key("ArrowRight", { shiftKey: true });
    expect(place("a")).toEqual([10, 0]);
    h.key("z", { ctrlKey: true });
    expect(place("a")).toEqual([0, 0]);
    h.key("y", { ctrlKey: true });
    expect(place("a")).toEqual([10, 0]);
  });

  it("orders, duplicates, groups, and deletes from the keyboard", () => {
    h.editor.select(["a"]);
    h.key("]");
    expect(h.items().map((item) => item.id)).toEqual(["b", "c", "a"]);
    h.key("d", { ctrlKey: true });
    expect(h.items()).toHaveLength(4);
    expect(place(h.selected()[0]!)).toEqual([24, 24]);
    h.key("Delete");
    expect(h.items()).toHaveLength(3);
    h.editor.select(["a", "b"]);
    h.key("g", { ctrlKey: true });
    expect(h.item("a").group).toBe(h.item("b").group);
    h.key("G", { ctrlKey: true, shiftKey: true });
    expect(h.item("a").group).toBe("");
    h.key("Escape");
    expect(h.selected()).toEqual([]);
    expect(h.key("ArrowLeft")).toBe(false);
  });

  it("walks the items in reading order, and brings each into view", () => {
    h.key("Enter");
    expect(h.selected()).toEqual(["b"]);
    h.key("Tab");
    expect(h.selected()).toEqual(["c"]);
    h.key("Tab");
    expect(h.selected()).toEqual(["a"]);
    h.key("Tab", { shiftKey: true });
    expect(h.selected()).toEqual(["c"]);
    updateItems(h.doc, new Map([["c", { x: 5000, y: 5000 }]]));
    h.editor.select(["b"]);
    h.key("Tab");
    expect(h.camera()).toEqual({ x: 4650, y: 4730, zoom: 1 });
    h.editor.select(["a"]);
    h.key("Enter");
    expect(h.editor.isWriting).toBe(true);
  });

  it("zooms from the keyboard", () => {
    h.key("+");
    expect(h.camera().zoom).toBeCloseTo(1.21);
    h.key("-");
    h.key("-");
    h.key("0");
    expect(h.camera().zoom).toBeCloseTo(1);
    h.key("1");
    expect(h.camera().zoom).toBeCloseTo(0.8);
    expect(h.key("t")).toBe(true);
    expect(h.editor.state.get().tool).toEqual({ name: "text" });
  });

  it("tells the bars what undo can do", () => {
    const now = () => [h.editor.state.get().canUndo, h.editor.state.get().canRedo];
    expect(now()).toEqual([true, false]);
    h.editor.undo();
    expect(now()).toEqual([false, true]);
    h.editor.redo();
    h.editor.clearUndo();
    expect(now()).toEqual([false, false]);
    h.editor.destroy();
  });
});

describe("the clipboard", () => {
  const board = () => {
    const data = new Map<string, string>();
    return { setData: (type: string, value: string) => data.set(type, value), getData: (type: string) => data.get(type) ?? "" } as unknown as DataTransfer;
  };

  it("copies items with their text, and pastes each copy a step further", () => {
    add("a", 0, 0, { text: 'say "hi"' });
    const data = board();
    expect(h.editor.copy(data)).toBe(false);
    h.editor.select(["a"]);
    expect(h.editor.copy(data)).toBe(true);
    expect(data.getData("text/plain")).toBe('say "hi"');
    expect([h.editor.pasteFrom(data), h.editor.pasteFrom(data)]).toEqual([true, true]);
    expect(h.items().map(({ x, y }) => [x, y])).toEqual([[0, 0], [24, 24], [48, 48]]);
    expect(h.items().at(-1)).toMatchObject({ text: 'say "hi"' });
  });

  it("pastes items from elsewhere, and plain text, in the middle of the view", () => {
    add("a", 5000, 5000);
    const data = board();
    data.setData("text/html", `<meta name="live-board" content="${encodeURIComponent(itemsToJson(h.items()))}">`);
    expect(h.editor.pasteFrom(data)).toBe(true);
    expect(place(h.selected()[0]!)).toEqual([350, 270]);
    const text = board();
    text.setData("text/plain", "x\ny");
    expect(h.editor.pasteFrom(text)).toBe(true);
    expect(h.selected()).toHaveLength(2);
    expect(h.editor.pasteFrom(board())).toBe(false);
  });

  it("0000155 REQ-003 AC-1: a copy from another board waits for its pictures, and one from this board doesn't", async () => {
    const picture = "p".repeat(43);
    add("a", 0, 0, { kind: "image", picture });
    h.editor.select(["a"]);
    h.editor.board = "alpha";
    const data = board();
    h.editor.copy(data);
    let arrive = () => {};
    h.editor.onForeign = vi.fn(() => new Promise<void>((resolve) => (arrive = resolve)));
    expect([h.editor.pasteFrom(data), h.items().length]).toEqual([true, 2]);
    expect(h.editor.onForeign).not.toHaveBeenCalled();
    h.editor.board = "beta";
    expect([h.editor.pasteFrom(data), h.items().length]).toEqual([true, 2]);
    expect(h.editor.onForeign).toHaveBeenCalledWith("alpha", [picture], []);
    arrive();
    await vi.waitFor(() => expect(h.items()).toHaveLength(3));
    h.editor.pasteFrom(data);
    h.editor.destroy();
    arrive();
    await Promise.resolve();
    expect(h.items()).toHaveLength(3);
  });

  it("falls back to the text when another page wrote broken board data", () => {
    for (const content of ["%", "not a board", encodeURIComponent('{"format":"live-board","items":[{"kind":"shape"}]}')]) {
      const data = board();
      data.setData("text/html", `<meta name="live-board" content="${content}">`);
      data.setData("text/plain", "words");
      expect(h.editor.pasteFrom(data)).toBe(true);
    }
    expect(h.items().map((item) => "text" in item && item.text)).toEqual(["words", "words", "words"]);
  });

  it("adds one item, or many, from a caller", () => {
    h.editor.add({ kind: "note", x: 1, y: 2 });
    expect(h.selected()).toHaveLength(1);
    h.editor.insert([]);
    expect(h.items()).toHaveLength(1);
  });
});
