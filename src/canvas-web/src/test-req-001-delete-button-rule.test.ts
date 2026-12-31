import { describe, expect, it } from "vitest";
import { isCompact } from "./board-input.ts";

const box = (width: number, height: number) => ({ left: 0, top: 0, width, height, fontSize: 14, padding: 8 });

describe("req-001-delete-button-rule: no control covers a small item", () => {
  it("AC-1: a box under 48 pixels on a side hides the handles", () => {
    for (const [width, height] of [
      [20, 15],
      [47, 100],
      [100, 47],
    ] as const) {
      expect(isCompact(box(width, height))).toBe(true);
    }
  });

  it("AC-2: a box of 48 pixels or more keeps the handles", () => {
    for (const [width, height] of [
      [48, 48],
      [200, 150],
    ] as const) {
      expect(isCompact(box(width, height))).toBe(false);
    }
  });
});
