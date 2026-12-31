import { describe, expect, it } from "vitest";
import { continueList, makeLink, toggleList, toggleMark, type Selected } from "./format-text.ts";

/** A text with its selection between bars. One bar is a caret. */
function field(marked: string): Selected {
  const [before = "", inside = "", after] = marked.split("|");
  if (after === undefined) return { value: before + inside, start: before.length, end: before.length };
  return { value: before + inside + after, start: before.length, end: before.length + inside.length };
}
const shown = (at: Selected | undefined): string | undefined =>
  at && (at.start === at.end ? `${at.value.slice(0, at.start)}|${at.value.slice(at.start)}` : `${at.value.slice(0, at.start)}|${at.value.slice(at.start, at.end)}|${at.value.slice(at.end)}`);

describe("0000151 req-001-styled-text: marks from buttons and keys", () => {
  it.each([
    ["a |word| b", "**", "a **|word|** b"],
    ["a **|word|** b", "**", "a |word| b"],
    ["a wo|rd b", "**", "a **|word|** b"],
    ["a | word |b", "**", "a  **|word|** b"],
    ["a |", "**", "a **|**"],
    ["**|word|**", "*", "***|word|***"],
    ["***|word|***", "*", "**|word|**"],
    ["***|word|***", "**", "*|word|*"],
    ["*|word|*", "**", "***|word|***"],
    ["|- one\n- two|", "**", "|- **one**\n- **two**|"],
    ["|one\n\ntwo|", "*", "|*one*\n\n*two*|"],
  ] as const)("AC-1: %j with %s gives %j", (before, mark, after) => {
    expect(shown(toggleMark(field(before), mark))).toBe(after);
  });

  it.each([
    ["one|", "dots", "- one|"],
    ["- one|", "dots", "one|"],
    ["a\n|one\ntwo|\nb", "numbers", "a\n|1. one\n2. two|\nb"],
    ["|- one\n2. two|", "dots", "|- one\n- two|"],
    ["|- one\n  - two|", "numbers", "|1. one\n  2. two|"],
    ["|", "dots", "- |"],
  ] as const)("AC-2: %j as a list of %s gives %j", (before, kind, after) => {
    expect(shown(toggleList(field(before), kind))).toBe(after);
  });

  it.each([
    ["- one|", "- one\n- |"],
    ["  9. nine|", "  9. nine\n  10. |"],
    ["- on|e", "- on\n- |e"],
    ["- one\n- |", "- one\n|"],
    ["plain|", undefined],
    ["- one\nplain|", undefined],
  ])("AC-2: a new line after %j gives %j", (before, after) => {
    expect(shown(continueList(field(before)))).toBe(after);
  });

  it("AC-3: names a link, and refuses what is none", () => {
    expect(shown(makeLink(field("see |the plan|.")))).toBe("see [the plan](https://|).");
    expect(shown(makeLink(field("see |the plan|."), "https://a.example/x"))).toBe("see [the plan](https://a.example/x|).");
    expect(shown(makeLink(field("|")))).toBe("[link](https://|)");
    expect(makeLink(field("|"), "https://a.example")).toBeUndefined();
    expect(makeLink(field("|a|"), "not a link")).toBeUndefined();
    expect(makeLink(field("|[a]|"), "https://a.example")).toBeUndefined();
  });
});
