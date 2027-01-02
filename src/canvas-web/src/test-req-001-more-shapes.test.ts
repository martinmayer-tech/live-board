import { addItem, SHAPES, type ShapeName } from "board-model";
import { beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "./editor-harness.ts";
import { itemSvg } from "./item-svg.ts";
import { SHAPE_GROUPS, SHAPE_LABELS } from "./shape-labels.ts";
import { shapeDetails } from "./shape-path.ts";

let h: Harness;
beforeEach(() => (h = createHarness()));

describe("REQ-001: shapes for diagrams (ADR-0144)", () => {
  it("every shape has one group and one name", () => {
    const shown = SHAPE_GROUPS.flatMap(({ shapes }) => shapes);
    expect([...shown].sort()).toEqual([...SHAPES].sort());
    expect(new Set(Object.values(SHAPE_LABELS)).size).toBe(SHAPES.length);
    expect(SHAPE_GROUPS.map(({ title }) => title)).toEqual(["Basic", "Flowchart", "Process (BPMN)", "Software (UML)", "Network"]);
  });

  it.each(SHAPES)("the lines inside %s stay in its box", (shape) => {
    for (const { x, y } of shapeDetails(shape, 200, 100).flat()) {
      expect(x).toBeGreaterThanOrEqual(-0.01);
      expect(x).toBeLessThanOrEqual(200.01);
      expect(y).toBeGreaterThanOrEqual(-0.01);
      expect(y).toBeLessThanOrEqual(100.01);
    }
  });

  it.each([["process", 2], ["eventMiddle", 1], ["eventEnd", 2], ["gatewayAll", 2], ["firewall", 9], ["server", 5], ["router", 6], ["heart", 0]] as [ShapeName, number][])("%s has %i lines inside", (shape, count) => {
    addItem(h.doc, { kind: "shape", shape, x: 0, y: 0, w: 100, h: 100 });
    expect(itemSvg(h.items()[0]!, () => 0).filter(({ tag }) => tag === "polyline")).toHaveLength(count);
  });

  it("tape starts as a coloured strip without an edge", () => {
    h.editor.setTool({ name: "shape", shape: "tape" });
    h.drag([[300, 300]]);
    expect(h.items()[0]).toMatchObject({ shape: "tape", w: 180, h: 40, fill: "#ffe58a", stroke: "none" });
  });
});
