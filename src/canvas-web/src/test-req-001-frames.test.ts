import { beforeEach, describe, expect, it } from "vitest";
import { addItem } from "board-model";
import { createHarness, type Harness } from "./editor-harness.ts";
import { hitItem, itemsIn } from "./item-shape.ts";
import { allTemplates, templateItems } from "./templates.ts";

let h: Harness;
const press = (x: number, y: number) => ({ pointerId: 1, button: 0, clientX: x, clientY: y }) as PointerEvent;

beforeEach(() => {
  h = createHarness();
  addItem(h.doc, { kind: "shape", id: "in", x: 150, y: 150, w: 100, h: 60 });
  addItem(h.doc, { kind: "shape", id: "edge", x: 450, y: 150, w: 100, h: 60 });
  addItem(h.doc, { kind: "frame", id: "f", x: 100, y: 100, w: 400, h: 300, text: "Plan" });
});

describe("frames (ADR-0115)", () => {
  it("lies behind the items that came before it", () => {
    expect(h.items().map(({ id }) => id)).toEqual(["f", "in", "edge"]);
    h.editor.select(["f"]);
    h.editor.order("front");
    expect(h.items()[0]!.id).toBe("f");
  });

  it("takes a press on its name and its edge, and none inside", () => {
    const at = (x: number, y: number) => hitItem(h.item("f"), { x, y }, 4);
    expect([at(110, 80), at(156, 72), at(97, 300), at(103, 300), at(300, 403)]).toEqual([true, true, true, true, true]);
    expect([at(170, 80), at(110, 71), at(300, 300), at(95, 300), at(300, 405), at(99, 80)]).toEqual([false, false, false, false, false, false]);
  });

  it("joins a selection box only when the box holds it whole", () => {
    expect(itemsIn(h.items(), { x: 120, y: 120, w: 200, h: 200 }).map(({ id }) => id)).toEqual(["in"]);
    expect(itemsIn(h.items(), { x: 90, y: 90, w: 500, h: 400 })).toHaveLength(3);
  });

  it("carries what lies inside it, and leaves the rest", () => {
    h.drag([[110, 90], [110, 290]], { ctrlKey: true });
    expect([h.item("f").y, h.item("in").y, h.item("edge").y]).toEqual([300, 350, 150]);
    h.key("ArrowRight");
    expect([h.item("f").x, h.item("in").x, h.item("edge").x]).toEqual([101, 151, 450]);
    h.editor.undo();
    h.editor.undo();
    expect([h.item("f").y, h.item("in").y]).toEqual([100, 150]);
  });

  it("moves an item in and out by its place alone", () => {
    h.drag([[200, 180], [700, 180]], { ctrlKey: true });
    h.editor.select(["f"]);
    h.editor.nudge(0, 10);
    expect([h.item("f").y, h.item("in").y]).toEqual([110, 150]);
  });

  it("leaves a locked item inside where it is", () => {
    h.editor.select(["in"]);
    h.editor.lock(true);
    h.editor.select(["f"]);
    h.editor.nudge(5, 0);
    expect([h.item("f").x, h.item("in").x]).toEqual([105, 150]);
  });

  it("brings its contents along when the selection lines up", () => {
    addItem(h.doc, { kind: "shape", id: "left", x: 0, y: 600, w: 50, h: 50 });
    h.editor.select(["f", "left"]);
    h.editor.align("left");
    expect([h.item("f").x, h.item("in").x, h.item("edge").x]).toEqual([0, 50, 450]);
  });

  it("copies its contents, and keeps them when it goes", () => {
    h.editor.select(["f"]);
    h.editor.duplicate();
    expect(h.items().filter(({ kind }) => kind === "frame")).toHaveLength(2);
    expect(h.items()).toHaveLength(5);
    h.editor.select(["f"]);
    h.editor.deleteSelected();
    expect(h.items()).toHaveLength(4);
  });

  it("resizes alone", () => {
    h.editor.select(["f"]);
    h.editor.resize(press(500, 400), "se", { x: 500, y: 400 });
    h.editor.pointerMove(press(600, 500), { x: 600, y: 500 });
    h.editor.pointerUp(press(600, 500));
    expect(h.item("f")).toMatchObject({ w: 500, h: 400 });
    expect(h.item("in")).toMatchObject({ x: 150, w: 100 });
  });

  it("draws with its tool, and names itself above the edge", () => {
    h.key("f");
    h.drag([[0, 500], [300, 700]]);
    const id = h.selected()[0]!;
    expect(h.item(id)).toMatchObject({ kind: "frame", x: 0, y: 500, w: 300, h: 200 });
    expect(h.textarea()!.style).toMatchObject({ top: "472px", left: "0px", fontSize: "16px" });
  });
});

describe("adding a template", () => {
  const swot = () => templateItems(allTemplates().find(({ id }) => id === "swot")!);

  it("goes beside the board, shows whole, and undoes in one step", () => {
    h.editor.insertTemplate(swot());
    const frame = h.items().filter(({ kind }) => kind === "frame").at(-1)!;
    expect([frame.x, frame.y]).toEqual([710, 100]);
    const { x, y, zoom } = h.camera();
    expect([x < 710, y < 100, x + 800 / zoom > 710 + frame.w, y + 600 / zoom > 100 + frame.h]).toEqual([true, true, true, true]);
    expect(h.selected()).toEqual([]);
    h.editor.undo();
    expect(h.items()).toHaveLength(3);
  });

  it("goes to the middle of an empty board", () => {
    h = createHarness();
    h.editor.insertTemplate(swot());
    const frame = h.items()[0]!;
    expect([frame.x + frame.w / 2, frame.y + frame.h / 2]).toEqual([400, 300]);
    h.editor.insertTemplate([]);
    expect(h.items()).toHaveLength(swot().length);
  });

  it("shows the selection with 2", () => {
    h.editor.select(["in"]);
    h.key("2");
    expect(h.camera()).toEqual({ x: -200, y: -120, zoom: 1 });
  });
});
