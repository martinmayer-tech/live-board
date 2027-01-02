import { listItems, type BoardItem } from "board-model";
import * as Y from "yjs";
import { BoardEditor, type Surface } from "./board-editor.ts";
import { measureText } from "./item-text.ts";
import { tableLayout } from "./table-layout.ts";
import type { Camera } from "./camera.ts";

/** Runs the real editor in Node, over a board with no renderer. Only tests import it. */
export interface Harness {
  doc: Y.Doc;
  editor: BoardEditor;
  items: () => readonly BoardItem[];
  item: (id: string) => BoardItem;
  selected: () => string[];
  camera: () => Camera;
  /** The number of points in the stroke that a hand is still making. */
  stroke: () => number;
  helpers: () => { lines: number; box: unknown };
  textarea: () => FakeField | null;
  /** The names under the open textarea. */
  names: () => FakeField;
  /** The buttons over the open textarea. */
  tools: () => FakeField[];
  covered: () => string | null;
  /** Presses at the first point, moves through the others, and lets go. */
  drag: (points: [number, number][], keys?: Partial<PointerEvent>) => void;
  key: (key: string, keys?: Partial<KeyboardEvent>) => boolean;
}

export class FakeField {
  className = "";
  ariaLabel = "";
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  value = "";
  maxLength = 0;
  scrollHeight = 20;
  selectionStart = 0;
  selectionEnd = 0;
  textContent = "";
  hidden = false;
  isConnected = true;
  children: (FakeField | string)[] = [];
  readonly attributes = new Map<string, string>();
  removed = false;
  private readonly listeners = new Map<string, ((e: unknown) => void)[]>();
  addEventListener(name: string, run: (e: unknown) => void): void {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), run]);
  }
  fire(name: string, event: object = {}): void {
    for (const run of this.listeners.get(name) ?? []) run({ preventDefault: () => {}, ...event });
  }
  /** No canvas here, so the page estimates widths. */
  getContext(): null {
    return null;
  }
  focus(): void {}
  append(...children: (FakeField | string)[]): void {
    this.children.push(...children);
  }
  replaceChildren(...children: FakeField[]): void {
    this.children = children;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  setSelectionRange(start: number, end: number): void {
    [this.selectionStart, this.selectionEnd] = [start, end];
  }
  setRangeText(letters: string, start: number, end: number): void {
    this.value = this.value.slice(0, start) + letters + this.value.slice(end);
    this.selectionStart = this.selectionEnd = start + letters.length;
  }
  dispatchEvent(event: Event): void {
    this.fire(event.type);
  }
  remove(): void {
    this.removed = true;
    this.fire("blur");
  }
}

export function createHarness(): Harness {
  const doc = new Y.Doc();
  let field: FakeField | null = null;
  let tools: FakeField | undefined;
  let names = new FakeField();
  (globalThis as { document?: unknown }).document = {
    activeElement: null,
    documentElement: { clientWidth: 800 },
    createElement: (tag: string) => {
      const made = new FakeField();
      if (tag === "textarea") field = made;
      if (tag === "div") tools = made;
      if (tag === "ul") names = made;
      return made;
    },
  };
  let items: BoardItem[] = [];
  let camera: Camera = { x: 0, y: 0, zoom: 1 };
  let shown = { lines: 0, box: null as unknown };
  let stroke = 0;
  let covered: string | null = null;
  const canvas = { style: {}, focus: () => {}, setPointerCapture: () => {}, hasPointerCapture: () => true, releasePointerCapture: () => {} };
  const surface: Surface = {
    canvas: canvas as unknown as HTMLCanvasElement,
    overlay: { append: () => {} } as unknown as HTMLElement,
    get camera() {
      return camera;
    },
    set camera(next) {
      camera = next;
      editor.refresh();
    },
    get items() {
      return items;
    },
    viewSize: () => ({ w: 800, h: 600 }),
    drawHelpers: (lines, box) => {
      shown = { lines: lines.length, box };
      stroke = 0;
    },
    drawStroke: (line) => (stroke = line.length),
    coverText: (id) => (covered = id),
    textHeight: (item) => (item.kind === "table" ? tableLayout(item, measureText).least : "text" in item ? item.text.split("\n").length * 30 : 0),
  };
  const editor = new BoardEditor(doc, surface);
  doc.on("update", () => {
    const before = new Map(items.map((item) => [item.id, item]));
    items = listItems(doc).map((item) => {
      const old = before.get(item.id);
      return old && JSON.stringify(old) === JSON.stringify(item) ? old : item;
    });
    editor.refresh();
  });
  const world = (x: number, y: number) => ({ x: x / camera.zoom + camera.x, y: y / camera.zoom + camera.y });
  const event = (x: number, y: number, keys: object) => ({ pointerId: 1, button: 0, clientX: x, clientY: y, ...keys }) as PointerEvent;
  return {
    doc,
    editor,
    items: () => items,
    item: (id) => items.find((item) => item.id === id) as BoardItem,
    selected: () => editor.state.get().selected.map((item) => item.id),
    camera: () => camera,
    stroke: () => stroke,
    helpers: () => shown,
    textarea: () => (field?.removed ? null : field),
    names: () => names,
    tools: () => (tools && !tools.removed ? (tools.children as FakeField[]) : []),
    covered: () => covered,
    drag([first, ...rest], keys = {}) {
      const [x, y] = first as [number, number];
      editor.pointerDown(event(x, y, keys), world(x, y));
      for (const [mx, my] of rest) editor.pointerMove(event(mx, my, keys), world(mx, my));
      editor.pointerUp(event(x, y, keys));
    },
    key: (key, keys = {}) => editor.keyDown({ key, ...keys } as KeyboardEvent),
  };
}
