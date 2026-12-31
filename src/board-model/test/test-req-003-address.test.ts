import { describe, expect, it } from "vitest";
import { BOARD_ID, BOARD_ID_PATTERN, ID_PATTERN, ITEM_ID } from "../src/index.ts";

describe("0000144 REQ-002: one pattern for each kind of id", () => {
  it("AC-1: a board id holds 1 to 64 lowercase letters, digits, and hyphens", () => {
    for (const id of ["a", "team-1", "a".repeat(64)]) expect(BOARD_ID_PATTERN.test(id)).toBe(true);
    for (const id of ["", "a".repeat(65), "Team", "a_b", "a/b", "a b", "a\n"]) expect(BOARD_ID_PATTERN.test(id)).toBe(false);
  });

  it("AC-1: the id of an object also holds capitals and underscores", () => {
    for (const id of ["A_b-9", "a".repeat(64)]) expect(ID_PATTERN.test(id)).toBe(true);
    for (const id of ["", "a".repeat(65), "a.b", "a/b"]) expect(ID_PATTERN.test(id)).toBe(false);
  });

  it("AC-2: a path takes the text of both", () => {
    const path = new RegExp(`^/(${BOARD_ID})/(${ITEM_ID})$`);
    expect(path.exec("/team/A_1")?.slice(1)).toEqual(["team", "A_1"]);
    expect(path.test("/Team/A_1")).toBe(false);
  });
});
