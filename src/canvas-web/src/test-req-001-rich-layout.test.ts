import { noteItem, type NoteItem } from "board-model";
import { describe, expect, it } from "vitest";
import { itemSvg } from "./item-svg.ts";
import { noteFoot } from "./note-foot.ts";
import { layoutText } from "./rich-layout.ts";

/** Each letter is 5 wide, and a bold one 6. */
const measure = (text: string, _size: number, bold: boolean) => text.length * (bold ? 6 : 5);
const frame = { width: 100, fontSize: 10, bold: false, align: "left" } as const;
const lay = (text: string, more = {}) => layoutText(text, { ...frame, ...more }, measure);
const words = (text: string, more = {}) => lay(text, more)?.lines.map((line) => line.map((run) => run.text));
const note = (more: Partial<NoteItem>) => noteItem({ id: "n", x: 1000, y: 0, w: 200, h: 120, text: "", colour: "#ffe58a", ...more });

describe("0000151 req-001-styled-text: styled lines", () => {
  it("AC-1: leaves text of one look to the board, and places each look", () => {
    expect(lay("plain words")).toBeUndefined();
    expect(lay("a **b** c")?.lines).toEqual([[{ text: "a ", x: 0, w: 10 }, { text: "b", bold: true, x: 10, w: 6 }, { text: " c", x: 16, w: 10 }]]);
  });

  it("AC-1: breaks at spaces, never inside a word with two looks, and a long word where it must", () => {
    expect(words("one **two** three four five", { width: 92 })).toEqual([["one ", "two", " three"], ["four five"]]);
    expect(words("aaaa bbbb cccc d**dddddd**d", { width: 100 })).toEqual([["aaaa bbbb cccc"], ["d", "dddddd", "d"]]);
    expect(words(`**${"x".repeat(40)}**`)).toEqual([["x".repeat(16)], ["x".repeat(16)], ["x".repeat(8)]]);
  });

  it("AC-2: sets a list in from its mark, and aligns it as one block", () => {
    const lines = lay("- one two three four\n  1. deep")?.lines ?? [];
    expect(lines.map((line) => line.map((run) => run.text))).toEqual([["•", "one two three"], ["four"], ["1.", "deep"]]);
    expect(lines[0]?.[1]?.x).toBe(13);
    expect(lines[1]?.[0]?.x).toBe(13);
    expect(lines[2]?.[1]?.x).toBe(27);
    const middle = lay("- a\n- abc", { align: "center" })?.lines ?? [];
    expect(middle[0]?.[1]?.x).toBe(middle[1]?.[1]?.x);
    expect(lay("**ab**", { align: "right" })?.lines[0]?.[0]?.x).toBe(88);
  });

  it("AC-1: an SVG file shows the same marks", () => {
    const text = itemSvg(note({ text: "**a** *b* https://a.example" }), measure).find((node) => node.tag === "text");
    expect(text?.children?.map(({ text: run, attrs }) => [run, attrs["fontWeight"], attrs["fontStyle"], attrs["textDecoration"]])).toEqual([
      ["a", 700, undefined, undefined], [" ", undefined, undefined, undefined], ["b", undefined, "italic", undefined], [" ", undefined, undefined, undefined], ["https://a.example", undefined, undefined, "underline"],
    ]);
  });
});

describe("0000151 req-002 and req-003: the foot of a note", () => {
  it("REQ-002 AC-2: shows tags in one row, and counts those that don't fit", () => {
    expect(noteFoot(note({}), measure)).toBeUndefined();
    expect(noteFoot(note({ tags: "a,b", author: "Ada" }), measure)).toMatchObject({ height: 36, chips: [{ text: "a", x: 8, w: 15 }, { text: "b", x: 27 }], writer: { text: "Ada", x: 8 } });
    expect(noteFoot(note({ tags: `${"x".repeat(24)},${"y".repeat(24)},z` }), measure)?.chips.map((chip) => chip.text)).toEqual(["x".repeat(24), "+2"]);
    expect(noteFoot(note({ w: 60, tags: "abcdefgh,bcdef" }), measure)?.chips.at(-1)?.text).toBe("+1");
  });

  it("REQ-003 AC-1: shortens a long name, and leaves a low note to its text", () => {
    expect(noteFoot(note({ author: "x".repeat(60) }), measure)?.writer?.text).toBe(`${"x".repeat(35)}…`);
    expect(noteFoot(note({ h: 60, author: "Ada", tags: "a" }), measure)).toBeUndefined();
  });

  it("REQ-003 AC-1: an SVG file shows tags and the name", () => {
    const texts = itemSvg(note({ text: "hi", tags: "risk", author: "Ada" }), measure).filter((node) => node.tag === "text" && node.text).map((node) => node.text);
    expect(texts).toEqual(["risk", "Ada"]);
  });
});
