import type { BoardMedia } from "./board-media.ts";
import { MAX_DOC_TEXT, addItem, deleteItems, updateItems, type ElementOf } from "board-model";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addFiles, docFiles } from "./add-pictures.ts";
import { inSight } from "./board-sight.ts";
import { describeSelection } from "./describe-items.ts";
import { addressAt, lineClass, looksOf } from "./doc-look.ts";
import { DOC_PADDING, docHeight, docLayout, layoutDoc } from "./doc-layout.ts";
import type { DocSource } from "./doc-source.ts";
import { docFileName } from "./DocWindow.tsx";
import { DocPage } from "./DocPage.tsx";
import { createHarness, type Harness } from "./editor-harness.ts";
import { findItems } from "./find-items.ts";
import { continueDoc, formatDoc, indentList, type DocCommand } from "./format-doc.ts";
import type { Selected } from "./format-text.ts";
import { itemSvg } from "./item-svg.ts";
import { docItem, itemsFromText } from "./paste-text.ts";

type Doc = ElementOf<"doc">;
/** Each letter is as wide as half its height. */
const measure = (text: string, size: number) => (text.length * size) / 2;
const page = (text: string, more: Partial<Doc> = {}): Doc => ({ ...docItem(""), text, w: 248, h: 400, fontSize: 10, ...more });
const lay = (text: string, more: Partial<Doc> = {}) => layoutDoc(page(text, more), measure);
const words = (text: string, more?: Partial<Doc>) => lay(text, more).texts.map((run) => run.text);

beforeEach(() => {
  createHarness();
});

describe("0000165 REQ-001: a document on the board (ADR-0149)", () => {
  it("puts blocks below each other, with larger headings", () => {
    const { texts, cut, height } = lay("# Big\nsmall **bold** [x](https://a.test)");
    expect(texts.map(({ text, x, size, bold, link }) => [text, x, size, bold === true, link])).toEqual([
      ["Big", DOC_PADDING, 19, true, false], ["small ", DOC_PADDING, 10, false, false], ["bold", DOC_PADDING + 30, 10, true, false], [" ", DOC_PADDING + 50, 10, false, false], ["x", DOC_PADDING + 55, 10, false, true],
    ]);
    expect([texts[0]?.y, texts[1]?.y, cut]).toEqual([DOC_PADDING, DOC_PADDING + 19 * 1.45, false]);
    expect(height).toBeCloseTo(2 * DOC_PADDING + 29 * 1.45);
  });

  it("breaks lines at the edge, and stops at the lower one", () => {
    expect(words(`${"word ".repeat(12).trim()}`)).toEqual([Array(8).fill("word").join(" "), Array(4).fill("word").join(" ")]);
    const low = lay("one\ntwo\nthree\nfour", { h: 2 * DOC_PADDING + 30 });
    expect([low.texts.map((run) => run.text), low.cut]).toEqual([["one", "two"], true]);
    const long = lay("word ".repeat(9000), { h: 100 });
    expect([long.texts.length, long.cut]).toEqual([3, true]);
    expect(lay("x".repeat(20_000), { h: 100 }).texts).toHaveLength(3);
  });

  it("sets lists, tasks, quotes, rules, code, and tables", () => {
    const list = lay("- a\n  1. b\n- [x] c\n- [ ] d");
    expect(list.texts.filter(({ text }) => text.length === 1 && text !== "•").map(({ x }) => x)).toEqual([39, 54, 39, 39]);
    expect(list.texts.filter(({ text }) => text === "•" || text === "1.")).toHaveLength(2);
    expect(list.ticks.map(({ done }) => done)).toEqual([true, false]);
    expect(lay("> a\n---").areas.map(({ w, h }) => [w, h])).toEqual([[3, 14.5], [200, 1]]);
    const code = lay("```\na\tb\n\n" + "x".repeat(40) + "\n```");
    expect(code.texts.map(({ text, mono }) => [text, mono])).toEqual([["a  b", true], ["x".repeat(34), true], ["x".repeat(6), true]]);
    const table = lay("| A | B |\n|-|-|\n| one two three four five | c |");
    expect(table.texts.map(({ text, bold }) => [text, bold === true])).toEqual([["A", true], ["B", true], ["one two three", false], ["four five", false], ["c", false]]);
    // A ground for the head, three lines across, and three down.
    expect(table.areas).toHaveLength(7);
    expect(lay("a `b`").areas).toHaveLength(1);
  });

  it("cuts each kind of block at the lower edge", () => {
    const low = { h: 2 * DOC_PADDING + 20 };
    for (const text of ["a\n> b", "a\n- b", "a\n- [ ] b", "a\n## b", "a\n\n\n---", "a\n\n| b |\n|-|\n| c |", "a\n```\nb\nc\n```"]) {
      const { cut, texts, areas, ticks } = lay(text, low);
      expect([text, cut, texts.map((run) => run.text)]).toEqual([text, true, ["a"]]);
      for (const mark of [...areas, ...ticks]) expect(mark.y).toBeLessThanOrEqual(low.h - DOC_PADDING);
    }
  });

  it("says that it is empty, and takes no room for empty lines at the end", () => {
    expect(words(" \n")).toEqual(["Empty document"]);
    expect(lay("a\n\n\n").height).toBe(lay("a").height);
  });

  it("keeps its drawing until it changes", () => {
    const item = page("a");
    expect(docLayout(item)).toBe(docLayout(item));
    expect(docHeight({ ...item, text: "a\n".repeat(100) })).toBeGreaterThan(1000);
  });

  it("draws the same in a file", () => {
    const nodes = itemSvg(page("- [x] `a b` ~~c~~\n[d](https://a.test) *e*"), measure);
    expect(nodes[0]?.attrs).toMatchObject({ width: 248, height: 400, fill: "#ffffff" });
    expect(nodes.filter(({ tag }) => tag === "polyline")).toHaveLength(1);
    expect(nodes.at(-1)?.children?.map(({ text, attrs }) => [text, attrs["textDecoration"], attrs["fontStyle"]])).toEqual([
      ["a\u00a0b", undefined, undefined], [" ", undefined, undefined], ["c", "line-through", undefined], ["d", "underline", undefined], [" ", undefined, undefined], ["e", undefined, "italic"],
    ]);
    expect(itemSvg(page("a\nb\nc", { h: 70, fill: "none" }), measure).filter(({ tag }) => tag === "circle")).toHaveLength(3);
  });

  it("has a name for a screen reader and the search, and draws inside its box", () => {
    const item = page("intro\n# The **plan**\nharbour", { x: 0, y: 0 });
    expect(describeSelection([item], [item])).toBe("Document: The plan");
    expect([findItems([item], "the plan").length, findItems([item], "sea").length]).toEqual([1, 0]);
    expect([inSight(item, { x: 280, y: 0, w: 9, h: 9 }), inSight(item, { x: 300, y: 0, w: 9, h: 9 })]).toEqual([true, false]);
  });
});

describe("0000165 REQ-002: the wide view", () => {
  let h: Harness;
  const open = (text: string, more: object = {}): [string, DocSource] => {
    const id = addItem(h.doc, { kind: "doc", x: 0, y: 0, w: 400, h: 300, text, ...more });
    h.editor.openText(id);
    return [id, h.editor.docSource(id) as DocSource];
  };
  beforeEach(() => {
    h = createHarness();
  });

  it("opens with the tool, a double click, and Enter, also for a viewer", () => {
    h.editor.setTool({ name: "doc" });
    h.drag([[300, 300]]);
    const [item] = h.items();
    expect(item).toMatchObject({ kind: "doc", w: 440, h: 560 });
    expect([h.editor.state.get().doc, h.editor.isWriting]).toEqual([item?.id, false]);
    h.editor.closeDoc();
    expect(h.editor.state.get().doc).toBeNull();
    h.editor.setReadOnly(true);
    h.editor.doubleClick({ x: 300, y: 300 });
    expect(h.editor.state.get().doc).toBe(item?.id);
    expect(h.editor.docSource(item?.id ?? "")).toBeUndefined();
  });

  it("lets nobody write in a locked document, or in one that is gone", () => {
    const [id] = open("a");
    updateItems(h.doc, new Map([[id, { locked: true }]]));
    expect(h.editor.docSource(id)).toBeUndefined();
    deleteItems(h.doc, [id]);
    expect(h.editor.docSource(id)).toBeUndefined();
  });

  it("writes changes that count from one text", () => {
    const [id, source] = open("one two three");
    source.write([{ from: 0, gone: 3, letters: "1" }, { from: 8, gone: 5, letters: "3333" }]);
    expect(h.item(id)).toMatchObject({ text: "1 two 3333" });
    expect([source.value, source.most]).toEqual(["1 two 3333", MAX_DOC_TEXT]);
  });

  it("takes back the work of the open view alone, in steps", () => {
    const [id] = open("a");
    const clock = vi.spyOn(Date, "now").mockReturnValue(10_000);
    const source = h.editor.docSource(id) as DocSource;
    const type = (letters: string, wait = 0) => {
      clock.mockReturnValue(Date.now() + wait);
      source.write([{ from: source.value.length, gone: 0, letters }]);
    };
    type("b");
    type("c", 100);
    type("d", 700);
    type("\n");
    source.cut();
    type("e");
    const seen = [];
    for (let i = 0; i < 6; i++) {
      source.undo();
      seen.push(source.value);
    }
    expect(seen).toEqual(["abcd\n", "abcd", "abc", "a", "a", "a"]);
    source.redo();
    source.redo();
    expect(source.value).toBe("abcd");
    type("!", 700);
    source.redo();
    expect(source.value).toBe("abcd!");
    for (let i = 0; i < 5; i++) source.redo();
    expect(h.items()).toHaveLength(1);
    clock.mockRestore();
  });

  it("tells of the changes of others, and not of its own", () => {
    const [id, source] = open("one two");
    const seen: unknown[] = [];
    const stop = source.watch((changes) => seen.push(changes));
    source.write([{ from: 0, gone: 1, letters: "O" }]);
    updateItems(h.doc, new Map([[id, { text: "One 2 two" }]]));
    updateItems(h.doc, new Map([[id, { text: "One two" }]]));
    stop();
    updateItems(h.doc, new Map([[id, { text: "" }]]));
    expect(seen).toEqual([[{ from: 4, gone: 0, letters: "2 " }], [{ from: 4, gone: 2, letters: "" }]]);
  });

  it("makes the box as tall as the text", () => {
    const [id] = open("line\n".repeat(60));
    h.editor.select([id]);
    h.editor.fitDocs();
    expect((h.item(id) as Doc).h).toBe(docHeight(h.item(id) as Doc));
    expect((h.item(id) as Doc).h).toBeGreaterThan(1000);
  });
});

describe("0000165 REQ-002: the buttons", () => {
  /** A bar marks the caret, and two bars the selection. */
  const read = (text: string): Selected => {
    const [start, end] = [text.indexOf("|"), text.lastIndexOf("|")];
    return { value: text.replaceAll("|", ""), start, end: start === end ? start : end - 1 };
  };
  const show = (at: Selected | undefined) => at && (at.start === at.end ? `${at.value.slice(0, at.start)}|${at.value.slice(at.start)}` : `${at.value.slice(0, at.start)}|${at.value.slice(at.start, at.end)}|${at.value.slice(at.end)}`);

  it.each<[DocCommand, string, string]>([
    ["bold", "a |b| c", "a **|b|** c"],
    ["italic", "|b|", "*|b|*"],
    ["strike", "a |b|", "a ~~|b|~~"],
    ["strike", "a ~~|b|~~", "a |b|"],
    ["code", "|", "`|`"],
    ["link", "|b|", "[b](https://|)"],
    ["heading2", "a\nb|c\nd", "a\n## b|c\nd"],
    ["heading0", "### b|c", "b|c"],
    ["heading1", "|a\n\n## b|", "|# a\n\n# b|"],
    ["dots", "|a\nb|", "|- a\n- b|"],
    ["numbers", "|a\nb|", "|1. a\n2. b|"],
    ["tasks", "|a\n- b\n- [x] c|", "|- [ ] a\n- [ ] b\n- [x] c|"],
    ["tasks", "|- [ ] a\n- [x] c|", "|- a\n- c|"],
    ["tasks", "  1. a|", "  - [ ] a|"],
    ["quote", "|a\nb|", "|> a\n> b|"],
    ["quote", "|> a\n> b|", "|a\nb|"],
    ["rule", "a|\nb", "a\n\n---\n|\nb"],
  ])("%s", (command, before, after) => {
    expect(show(formatDoc(read(before), command))).toBe(after);
  });

  it("adds a table with the caret in its first cell", () => {
    expect(formatDoc({ value: "", start: 0, end: 0 }, "table")).toEqual({ value: "| Column | Column |\n| --- | --- |\n|  |  |\n", start: 2, end: 2 });
  });

  it.each([
    ["- [x] a|", "- [x] a\n- [ ] |"], ["- [ ] |", "|"], ["a\n> b|", "a\n> b\n> |"], ["> |", "|"], ["1. a|", "1. a\n2. |"], ["- a|b", "- a\n- |b"], ["a|", undefined],
  ])("a new line goes on: %s", (before, after) => {
    expect(show(continueDoc(read(before)))).toBe(after);
  });

  it("moves a list in and out, and leaves other lines alone", () => {
    expect(show(indentList(read("- a|"), 1))).toBe("  - a|");
    expect(show(indentList(read("|  - a\n\t- b|"), -1))).toBe("|- a\n- b|");
    expect(indentList(read("a|"), 1)).toBeUndefined();
  });
});

describe("0000165 REQ-002: the looks while a person writes", () => {
  const parts = (line: string) => looksOf(line).map(({ kind, from, to }) => [kind, line.slice(from, to)]);

  it("finds each look with its signs", () => {
    expect(parts("## a **b**")).toEqual([["sign", "## "], ["bold", "**b**"], ["sign", "**"], ["sign", "**"]]);
    expect(parts("- [x] *a*")).toEqual([["task", "- [x]"], ["italic", "*a*"], ["sign", "*"], ["sign", "*"]]);
    expect(parts("  - a")).toEqual([["dot", "-"]]);
    expect(parts("> ~~a~~")).toEqual([["sign", "> "], ["strike", "~~a~~"], ["sign", "~~"], ["sign", "~~"]]);
    expect(parts("`**a**` __b__ _c_")).toEqual([["code", "`**a**`"], ["sign", "`"], ["sign", "`"], ["bold", "__b__"], ["sign", "__"], ["sign", "__"], ["italic", "_c_"], ["sign", "_"], ["sign", "_"]]);
    expect(parts("[a *b*](https://x.test/_y_) https://z.test/_a_")).toEqual([["sign", "["], ["link", "a *b*"], ["italic", "*b*"], ["sign", "*"], ["sign", "*"], ["sign", "](https://x.test/_y_)"], ["link", "https://z.test/_a_"]]);
    expect(parts("2*3*4 snake_case_name")).toEqual([]);
    expect(looksOf(`**${"a".repeat(5000)}**`)).toEqual([]);
  });

  it("knows the kind of a line, and the address under the pointer", () => {
    expect(["# a", "### a", "##### a", "> a", "a # b", "#a"].map(lineClass)).toEqual(["doc-h1", "doc-h3", "doc-h3", "doc-quote", undefined, undefined]);
    const line = "see [a](https://x.test) and https://y.test";
    expect([addressAt(line, 5), addressAt(line, 30), addressAt(line, 1)]).toEqual(["https://x.test", "https://y.test", undefined]);
  });
});

describe("0000165 REQ-002 and REQ-003: a document to read, and its files", () => {
  const html = (text: string, onTick?: () => void) => renderToStaticMarkup(createElement(DocPage, { text, onTick })).replaceAll(/<\/?(?:span|article)[^>]*>/g, "");

  it("has real headings, lists, and tables", () => {
    expect(html("# A\n## B\none\ntwo")).toBe('<h2 class="doc-h1">A</h2><h3 class="doc-h2">B</h3><p>onetwo</p>');
    expect(html("- a\n  - b\n- c\n\n3. d\n4. e")).toBe("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol start=\"3\"><li>d</li><li>e</li></ol>");
    expect(html("- a\n1. b")).toBe("<ul><li>a</li></ul><ol start=\"1\"><li>b</li></ol>");
    expect(html("  - a\n- b")).toBe("<ul><li><ul><li>a</li></ul></li><li>b</li></ul>");
    expect(html("| A |\n|-|\n| **b** |\n---\n> q\n```\n<c>\n```")).toBe('<div class="doc-table"><table><thead><tr><th scope="col">A</th></tr></thead><tbody><tr><td><strong>b</strong></td></tr></tbody></table></div><hr/><blockquote>q</blockquote><pre tabindex="0"><code>&lt;c&gt;</code></pre>');
    expect(html("~~a~~ _b_ `c` [d](https://x.test)")).toBe('<p><s>a</s> <em>b</em> <code>c</code> <a href="https://x.test" target="_blank" rel="noopener noreferrer">d</a></p>');
  });

  it("lets only a writer tick", () => {
    expect(html("- [x] a")).toContain('<input type="checkbox" disabled="" checked=""/>a');
    expect(html("- [ ] a", () => {})).toContain('<input type="checkbox"/>a');
  });

  it("names the file after the document", () => {
    expect(["# Café plan: 2", "", "---", `# ${"x".repeat(90)}`].map(docFileName)).toEqual(["cafe-plan-2.md", "document.md", "document.md", `${"x".repeat(60)}.md`]);
  });

  it("makes a document of Markdown and of long text", () => {
    expect(itemsFromText("# A\n- b")).toMatchObject([{ kind: "doc", text: "# A\n- b", w: 440, h: 200 }]);
    expect(itemsFromText("a\n| b | c |\n|---|---|")).toMatchObject([{ kind: "doc" }]);
    expect(itemsFromText("word ".repeat(1000))).toMatchObject([{ kind: "doc", h: 560 }]);
    expect(itemsFromText("# one line")).toMatchObject([{ kind: "text" }]);
    expect(itemsFromText("- a\n- b")).toMatchObject([{ kind: "note" }, { kind: "note" }]);
  });

  it("takes files of Markdown and text, and says what is too long", async () => {
    const h = createHarness();
    const files = [new File(["\ufeff# A\r\nb"], "a.MD"), new File(["x".repeat(MAX_DOC_TEXT + 1)], "b.txt", { type: "text/plain" }), new File(["x"], "c.pdf")];
    expect(docFiles(files)).toHaveLength(2);
    const pictures = { add: vi.fn(), tell: vi.fn(), media: {} as BoardMedia };
    await addFiles(files, pictures, h.editor, { x: 300, y: 300 });
    expect(h.items()).toMatchObject([{ kind: "doc", text: "# A\nb", x: 80 }, { kind: "doc", x: 104 }]);
    expect([pictures.add.mock.calls.length, pictures.tell.mock.calls]).toEqual([0, [["b.txt is too long for one document, so its end is missing."]]]);
    h.editor.undo();
    expect(h.items()).toHaveLength(1);
  });
});
