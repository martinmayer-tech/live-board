import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  BoardModelError, MAX_DOC_TEXT, addFacts, addItem, digestOf, docTitle, liveTextOf, parseDoc, parseText, plainDoc, readItem, taskAt, updateItems, type DocBlock,
} from "../src/index.ts";

const one = (text: string): DocBlock => parseDoc(text)[0] as DocBlock;
const runs = (text: string) => (one(text) as { runs: unknown }).runs;

describe("0000165 REQ-001: a document as blocks (ADR-0149)", () => {
  it("reads headings, rules, quotes, and empty lines", () => {
    expect(parseDoc("# One\n## Two ##\n###### Six\n\n---\n***\n> said\n>\n#no\n")).toEqual([
      { kind: "heading", level: 1, runs: [{ text: "One" }] },
      { kind: "heading", level: 2, runs: [{ text: "Two" }] },
      { kind: "heading", level: 3, runs: [{ text: "Six" }] },
      { kind: "gap" }, { kind: "rule" }, { kind: "rule" },
      { kind: "quote", runs: [{ text: "said" }] },
      { kind: "quote", runs: [] },
      { kind: "text", runs: [{ text: "#no" }] },
      { kind: "gap" },
    ]);
  });

  it("reads lists and tasks with their levels", () => {
    expect(parseDoc("- a\n  * b\n1. c\n- [ ] open\n\t- [X] done\n- [x]\n- [y] no")).toEqual([
      { kind: "item", mark: "•", level: 0, runs: [{ text: "a" }], line: 0 },
      { kind: "item", mark: "•", level: 1, runs: [{ text: "b" }], line: 1 },
      { kind: "item", mark: "1.", level: 0, runs: [{ text: "c" }], line: 2 },
      { kind: "item", mark: "•", level: 0, runs: [{ text: "open" }], done: false, line: 3 },
      { kind: "item", mark: "•", level: 1, runs: [{ text: "done" }], done: true, line: 4 },
      { kind: "item", mark: "•", level: 0, runs: [], done: true, line: 5 },
      { kind: "item", mark: "•", level: 0, runs: [{ text: "[y] no" }], line: 6 },
    ]);
    expect(one(`${" ".repeat(40)}- deep`)).toMatchObject({ level: 5 });
  });

  it("reads code between its marks, also without an end", () => {
    expect(parseDoc("```ts x\n# a\n\n~~~\n```\nb")).toEqual([{ kind: "code", language: "ts", text: "# a\n\n~~~", line: 0, lines: 5 }, { kind: "text", runs: [{ text: "b" }] }]);
    expect(parseDoc("~~~\nlast")).toEqual([{ kind: "code", language: "", text: "last", line: 0, lines: 2 }]);
  });

  it("reads tables as wide as their head", () => {
    const words = (text: string) => parseDoc(text).map((block) => (block.kind === "table" ? block.rows.map((row) => row.map((cell) => cell.map((run) => run.text).join(""))) : block.kind));
    expect(words("| A | B |\n|---|:-:|\n| 1 |\n| 2 | 3\\|4 | 5 |\nend")).toEqual([[["A", "B"], ["1", ""], ["2", "3|4"]], "text"]);
    expect(words("A | B\n--- | ---\nx | **y**")).toEqual([[["A", "B"], ["x", "y"]]]);
    expect(words("A | B\nnot | a rule")).toEqual(["text", "text"]);
    expect(words("A\n---")).toEqual(["text", "rule"]);
  });

  it("reads the looks of words", () => {
    expect(runs("a `b*c*` ~~d **e**~~ __f__ _g_ h")).toEqual([
      { text: "a " }, { text: "b*c*", code: true }, { text: " " }, { text: "d ", strike: true }, { text: "e", strike: true, bold: true },
      { text: " " }, { text: "f", bold: true }, { text: " " }, { text: "g", italic: true }, { text: " h" },
    ]);
    expect(runs("**bold `code` more**")).toEqual([{ text: "bold ", bold: true }, { text: "code", bold: true, code: true }, { text: " more", bold: true }]);
    expect(runs("\\*no\\* ![cat](https://a.test/c.png) snake_case_name [x](https://b.test)")).toEqual([
      { text: "*" }, { text: "no" }, { text: "*" }, { text: " " }, { text: "cat", href: "https://a.test/c.png" }, { text: " snake_case_name " }, { text: "x", href: "https://b.test" },
    ]);
    expect(runs("- - -")).toBeDefined();
  });

  it("leaves the text of other objects as it was", () => {
    expect(parseText("`a` ~~b~~ _c_ \\*")).toEqual([{ mark: "", level: 0, runs: [{ text: "`a` ~~b~~ _c_ \\*" }] }]);
  });

  it("finds the task of a line", () => {
    const text = "# T\n- [ ] a\n  1. [x] b\nc";
    expect([taskAt(text, 1), taskAt(text, 2)]).toEqual([{ at: 7, done: false }, { at: 18, done: true }]);
    expect([taskAt(text, 0), taskAt(text, 3), taskAt(text, 9), taskAt("- a", 0)]).toEqual(Array(4).fill(undefined));
  });

  it("gives the words and the title", () => {
    const text = "intro **x**\n\n## Plan _A_\n- [ ] do\n| a | b |\n|--|--|\n| c | d |\n---\n```\ncode\n```";
    expect(plainDoc(text)).toBe("intro x\nPlan A\ndo\na b\nc d\ncode");
    expect([docTitle(text), docTitle("\n- first\nsecond"), docTitle(""), docTitle(`# ${"x".repeat(200)}`).length]).toEqual(["Plan A", "first", "", 120]);
    expect(docTitle("# \nwords")).toBe("words");
  });
});

describe("0000165 REQ-002 and REQ-003: a document on a board", () => {
  const box = { x: 0, y: 0, w: 400, h: 500 };

  it("holds more text than a text block, up to its limit", () => {
    const doc = new Y.Doc();
    addItem(doc, { kind: "doc", id: "d", ...box, text: "a".repeat(MAX_DOC_TEXT) });
    expect(() => updateItems(doc, new Map([["d", { text: "a".repeat(MAX_DOC_TEXT + 1) }]]))).toThrow(BoardModelError);
    expect(readItem(doc, "d")).toMatchObject({ kind: "doc", fill: "#ffffff", fontSize: 14 });
  });

  it("gives an editor one clean live text", () => {
    const doc = new Y.Doc();
    addItem(doc, { kind: "doc", id: "d", ...box, text: "a\r\nb" });
    const text = liveTextOf(doc, "d") as Y.Text;
    expect(text.toJSON()).toBe("a\nb");
    text.insertEmbed(1, { x: 1 });
    expect([liveTextOf(doc, "d") === text, text.toDelta()]).toEqual([true, [{ insert: "a\nb" }]]);
    let writes = 0;
    doc.on("update", () => writes++);
    liveTextOf(doc, "d");
    expect([writes, liveTextOf(doc, "gone")]).toEqual([0, undefined]);
    addItem(doc, { kind: "stamp", id: "s", x: 0, y: 0, w: 9, h: 9 });
    expect(liveTextOf(doc, "s")).toBeUndefined();
  });

  it("gives its words to the search and takes them from agents", () => {
    const doc = new Y.Doc();
    addFacts(doc, [{ kind: "doc", id: "d", x: 0, y: 0, text: `# Brief\n${"word ".repeat(1000)}**harbour**` }], "Robot");
    const { words, sketch } = digestOf(doc);
    expect([words.startsWith("Brief word"), words.includes("harbour"), sketch.marks.length]).toEqual([true, true, 1]);
  });
});

describe("0000165 REQ-001: awkward documents", () => {
  const rows = (text: string) => (one(text) as Extract<DocBlock, { kind: "table" }>).rows.map((row) => row.map((cell) => cell.map((run) => run.text).join("")));

  it("forgives spaces around marks", () => {
    expect(parseDoc("  ```\na\n ``` \n \t\n  words  \n#   Wide")).toMatchObject([{ kind: "code", text: "a", line: 0, lines: 3 }, { kind: "gap" }, { kind: "text", runs: [{ text: "words" }] }, { kind: "heading", runs: [{ text: "Wide" }] }]);
    expect(rows("  | A | B |  \n | - | - | \n | | 2 | ")).toEqual([["A", "B"], ["", "2"]]);
    expect(rows("|A|\n|-|\n|")).toEqual([["A"], [""]]);
    expect(parseDoc("a\n| b |\n|---|\n| c |\n\nd")).toMatchObject([{ kind: "text" }, { kind: "table", line: 1, lines: 3 }, { kind: "gap" }, { kind: "text" }]);
    expect(parseDoc("a\n```\nb")).toMatchObject([{ kind: "text" }, { kind: "code", line: 1, lines: 2 }]);
  });

  it("needs a bar in both lines of a head, and a mark at the start of a line", () => {
    expect(parseDoc("A\n|-|").map(({ kind }) => kind)).toEqual(["text", "text"]);
    expect(parseDoc("a # b\nc ```\nd > e").map(({ kind }) => kind)).toEqual(["text", "text", "text"]);
  });

  it("reads a hostile line quickly, and leaves a very long one as it is", () => {
    const from = performance.now();
    for (const sign of ["**a ", "~~a ", "__a ", "_a ", "`a", "[a](", "\\", "| ", "> ", "- [ ] "]) parseDoc(sign.repeat(50_000 / sign.length));
    expect(performance.now() - from).toBeLessThan(1500);
    expect(runs(`**${"a".repeat(4000)}**`)).toHaveLength(1);
    expect(runs(`**${"a".repeat(3996)}**`)).toMatchObject([{ bold: true }]);
  });
});

describe("0000165 REQ-001: names and words of awkward documents", () => {
  it("trims what it gives", () => {
    expect(docTitle("  first line  ")).toBe("first line");
    expect(docTitle("```\n  code  \n```")).toBe("code");
    expect(plainDoc("a\n```\n   \n```\n> \n|x|\n|-|\n| |\nb")).toBe("a\nx\n\nb");
    expect(parseDoc("## a#b ##")).toMatchObject([{ kind: "heading", level: 2, runs: [{ text: "a#b" }] }]);
    expect(taskAt("- [ ]", 0)).toEqual({ at: 3, done: false });
    expect(taskAt("", 1)).toBeUndefined();
  });
});
