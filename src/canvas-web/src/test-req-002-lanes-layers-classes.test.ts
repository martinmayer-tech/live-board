import { LAYERS_ROOT, addItem, lanesOf, listLayers, type ElementOf } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { classLayout } from "./class-box.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { labelRoom, type FrameItem } from "./item-shape.ts";
import { itemSvg } from "./item-svg.ts";
import { fitWords, laneLabels } from "./lane-layout.ts";

vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
vi.mock("./item-text.ts", async (original) => ({ ...(await original<object>()), measureText: (text: string) => text.length * 8 }));
const { LanesPanel } = await import("./LanesPanel.tsx");
const { LayersPanel } = await import("./LayersPanel.tsx");

/** Each letter is as wide as half its height. */
const measure = (text: string, size: number) => (text.length * size) / 2;
let h: Harness;
beforeEach(() => {
  h = createHarness();
  h.doc.on("update", () => h.editor.setLayers(listLayers(h.doc)));
});
const box = { w: 100, h: 60 };

describe("req-002-lanes: a frame with lanes (ADR-0151)", () => {
  const frame = () => h.item("f") as FrameItem;
  const open = () => mount({ type: () => createElement(LanesPanel, { frame: frame(), onChange: (patch) => h.editor.change(new Map([["f", patch]])) }), props: {} });
  const rename = (panel: ReturnType<typeof open>, label: string, value: string) => (panel.named(label)?.["onBlur"] as (e: unknown) => void)({ target: { value } });

  it("AC-1: a person adds lanes, names them, sizes them, turns them, and takes them out", () => {
    addItem(h.doc, { kind: "frame", id: "f", x: 0, y: 0, w: 400, h: 300 });
    const panel = open();
    expect(panel.has("lanes-down")).toBe(false);
    for (let i = 0; i < 3; i++) panel.click("lane-add");
    expect([frame().lanes, lanesOf(frame()).map(({ h }) => Math.round(h))]).toEqual(["Lane 1\nLane 2\nLane 3", [100, 100, 100]]);
    rename(panel, "Name of lane 2", " Shop ");
    rename(panel, "Name of lane 1", "");
    expect(frame().lanes).toBe(" \nShop\nLane 3");
    panel.click("Make lane 2 larger");
    const [first, second] = lanesOf(frame());
    expect(second!.h / first!.h).toBeCloseTo(1.25, 1);
    panel.click("Make lane 2 smaller");
    expect(lanesOf(frame()).map(({ h }) => Math.round(h))).toEqual([100, 100, 100]);
    panel.click("lanes-down");
    expect([frame().laneWay, lanesOf(frame())[0]!.h]).toEqual(["columns", 300]);
    panel.click("Remove lane 1");
    expect(frame().lanes).toBe("Shop\nLane 3");
    panel.click("Remove lane 1");
    panel.click("Remove lane 1");
    expect([frame().lanes, frame().laneSizes]).toEqual(["", ""]);
  });

  it("AC-1: names stand in the strip of their lane, and lose what doesn't fit", () => {
    addItem(h.doc, { kind: "frame", id: "f", x: 10, y: 20, w: 400, h: 200, lanes: "Customer\nA very long name of a lane" });
    const [one, two] = laneLabels(frame(), measure);
    expect([one!.label, one!.cx, one!.cy, one!.upright]).toEqual(["Customer", 26, 70, true]);
    expect(two!.label).toMatch(/^A very lo.*…$/);
    expect(measure(two!.label, 14)).toBeLessThanOrEqual(84);
    expect([fitWords("abc", 3, (text) => text.length), fitWords("abcd", 3, (text) => text.length), fitWords("abc", 0, (text) => text.length)]).toEqual(["abc", "ab…", ""]);
    h.editor.change(new Map([["f", { laneWay: "columns" }]]));
    expect(laneLabels(frame(), measure).map(({ cx, cy, upright }) => [cx, cy, upright])).toEqual([[110, 36, false], [310, 36, false]]);
  });

  it("AC-1: a press on the name of a lane takes the frame, and one beside it doesn't", () => {
    addItem(h.doc, { kind: "frame", id: "f", x: 0, y: 0, w: 400, h: 200, lanes: "One\nTwo" });
    h.drag([[16, 150]]);
    expect(h.selected()).toEqual(["f"]);
    h.drag([[60, 150]]);
    expect(h.selected()).toEqual([]);
  });

  it("AC-1: an SVG file shows the lanes, and a frame without any stays one box", () => {
    addItem(h.doc, { kind: "frame", id: "f", x: 0, y: 0, w: 400, h: 200, lanes: "One\n " });
    const nodes = itemSvg(frame(), measure);
    expect(nodes.filter(({ tag }) => tag === "rect")).toHaveLength(5);
    const names = nodes.filter(({ text }) => text === "One");
    expect(names.map(({ attrs }) => attrs["transform"])).toEqual(["rotate(-90 16 50)"]);
    h.editor.change(new Map([["f", { lanes: "" }]]));
    expect(itemSvg(frame(), measure).filter(({ tag }) => tag === "rect")).toHaveLength(1);
  });
});

describe("req-002-classes: a class box (ADR-0151)", () => {
  const shape = (text: string, more: object = {}) => ({ text, w: 200, h: 200, fontSize: 10, ...more });

  it("AC-2: the name is bold in the middle, and each next part starts under a rule at the left", () => {
    const { parts, rules, step } = classLayout(shape("«interface»\nShape\n--\n+a\n+b\n--\n+draw()"), measure);
    expect(parts.map(({ lines, bold, middle }) => [lines, bold, middle])).toEqual([[["«interface»"], false, true], [["Shape"], true, true], [["+a", "+b"], false, false], [["+draw()"], false, false]]);
    expect(rules).toEqual([6 + 2 * step + 6, 6 + 2 * step + 12 + 2 * step + 6]);
    expect(parts.map(({ y }) => y)).toEqual([6, 6 + step, 18 + 2 * step, 30 + 4 * step]);
  });

  it("AC-2: a class without members is a name alone, and lines past the edge don't show", () => {
    expect(classLayout(shape("Name"), measure)).toMatchObject({ parts: [{ lines: ["Name"] }], rules: [] });
    const low = classLayout(shape("Name\n--\na\nb\nc\nd\n--\ne", { h: 50 }), measure);
    expect([low.parts.map(({ lines }) => lines), low.rules.length]).toEqual([[["Name"], ["a"]], 1]);
    expect(classLayout(shape("Name\n--\n", { h: 4 }), measure)).toMatchObject({ parts: [], rules: [] });
  });

  it("AC-2: an SVG file shows the parts, and a new box has them from the start", () => {
    h.editor.setTool({ name: "shape", shape: "classBox" });
    h.drag([[10, 10]]);
    const item = h.items()[0] as ElementOf<"shape">;
    expect(item).toMatchObject({ shape: "classBox", text: "Name\n--\nfield\n--\noperation()" });
    const nodes = itemSvg(item, (text, size) => measure(text, size));
    expect([nodes.filter(({ tag }) => tag === "polyline").length, nodes.filter(({ tag }) => tag === "text").map(({ attrs }) => attrs["textAnchor"])]).toEqual([2, ["middle", "start", "start"]]);
  });

  it("the words of a person stand under the head", () => {
    expect([labelRoom({ shape: "person", h: 100 }, 10), labelRoom({ shape: "rect", h: 100 }, 10)]).toEqual([{ y: 60, h: 50 }, { y: 10, h: 100 }]);
  });
});

describe("req-002-layers: the layers of a board (ADR-0151)", () => {
  const layers = () => listLayers(h.doc);
  const type = (panel: ReturnType<typeof mount>, value: string) => (panel.named("layer-new")?.["onChange"] as (e: unknown) => void)({ target: { value } });
  const submit = (panel: ReturnType<typeof mount>) => (panel.all((_, tag) => tag === "form")[0]?.["onSubmit"] as (e: unknown) => void)({ preventDefault: () => {} });

  it("AC-3: a person adds a layer, puts objects in it, hides it, locks it, renames it, and deletes it", () => {
    addItem(h.doc, { kind: "shape", id: "a", x: 0, y: 0, ...box });
    const panel = mount(createElement(LayersPanel, { editor: h.editor }));
    expect(panel.text()).toBe("");
    h.editor.showPanel("layers");
    submit(panel);
    expect(layers()).toEqual([]);
    type(panel, "Notes");
    submit(panel);
    expect(layers().map(({ name }) => name)).toEqual(["Notes"]);
    expect([panel.has("layer-take"), panel.named("layer-new")?.["value"]]).toEqual([false, ""]);
    h.editor.select(["a"]);
    panel.click("layer-take");
    expect(h.item("a").layer).toBe(layers()[0]!.id);
    panel.click("layer-none");
    expect([h.item("a").layer, panel.has("layer-none")]).toEqual(["", false]);
    panel.click("layer-hide");
    panel.click("layer-lock");
    expect(layers()).toMatchObject([{ hidden: true, locked: true }]);
    (panel.named("Name of layer Notes")?.["onBlur"] as (e: unknown) => void)({ target: { value: "Ideas" } });
    expect(layers()[0]!.name).toBe("Ideas");
    h.editor.undo();
    expect(layers()[0]!.name).toBe("Notes");
    panel.click("Delete layer Notes");
    expect(layers()).toEqual([]);
    h.editor.undo();
    expect(layers()).toHaveLength(1);
    panel.click("Close the panel");
    expect(panel.text()).toBe("");
  });

  it("AC-3: a viewer sees the layers and changes none", () => {
    h.editor.addLayer("Notes");
    h.editor.setReadOnly(true);
    h.editor.showPanel("layers");
    const panel = mount(createElement(LayersPanel, { editor: h.editor }));
    expect([panel.has("layer-new"), panel.named("layer-hide")?.["disabled"], panel.has("Delete layer Notes")]).toEqual([false, true, false]);
    h.editor.deleteLayer(layers()[0]!.id);
    expect(h.doc.getMap(LAYERS_ROOT).size).toBe(1);
  });
});
