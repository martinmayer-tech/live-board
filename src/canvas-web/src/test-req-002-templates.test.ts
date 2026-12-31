import { describe, expect, it } from "vitest";
import { connectorPoints, type BoardItem } from "board-model";
import { segmentMeets } from "./geometry.ts";
import { isBox, withContents } from "./item-shape.ts";
import { TEMPLATE_GROUPS, allTemplates, findTemplates, templateItems } from "./templates.ts";

describe("templates (ADR-0115)", () => {
  it("covers every group, with a name and an id of its own for each", () => {
    expect(new Set(allTemplates().map(({ group }) => group))).toEqual(new Set(TEMPLATE_GROUPS));
    expect(new Set(allTemplates().map(({ id }) => id)).size).toBe(allTemplates().length);
    expect(new Set(allTemplates().map(({ name }) => name)).size).toBe(allTemplates().length);
  });

  it("builds each inside its frames", () => {
    for (const template of allTemplates()) {
      const items = templateItems(template);
      expect(items, template.id).toHaveLength(template.build().length);
      const frames = items.filter((item) => item.kind === "frame");
      // A prototype has one frame for each screen, and a kanban board one for each column.
      expect(frames.length > 1, template.id).toBe(template.group === "Prototypes" || template.id === "kanban");
      expect(withContents(items, frames), template.id).toHaveLength(items.length);
      expect(templateItems(template)).toBe(items);
    }
  });

  it("keeps the lines and notes of each apart", () => {
    for (const template of allTemplates()) {
      const items = templateItems(template);
      const notes = items.filter((item) => item.kind === "note");
      const apart = (a: BoardItem, b: BoardItem) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      for (const [i, note] of notes.entries()) for (const other of notes.slice(i + 1)) expect(apart(note, other), template.id).toBe(true);
      for (const line of items) {
        if (line.kind !== "connector") continue;
        expect(line.from && line.to, template.id).toBeTruthy();
        const others = items.filter((item) => isBox(item) && item.kind === "shape" && item.id !== line.from && item.id !== line.to);
        const points = connectorPoints(line);
        for (const other of others) expect(points.slice(1).some((point, i) => segmentMeets(points[i]!, point, other)), template.id).toBe(false);
      }
    }
  });

  it("finds templates by name, group, and use", () => {
    expect(findTemplates("  ")).toHaveLength(allTemplates().length);
    expect(findTemplates("SWOT").map(({ id }) => id)).toEqual(["swot"]);
    expect(findTemplates("retro sprint").map(({ id }) => id)).toEqual(["start-stop-continue"]);
    expect(findTemplates("nothing-like-it")).toEqual([]);
  });
});
