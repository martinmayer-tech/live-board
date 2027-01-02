import { LANGUAGES, addItem, type ElementOf, type Language } from "board-model";
import { beforeEach, describe, expect, it } from "vitest";
import { CODE_LOOK, LANGUAGE_NAMES, codeLayout } from "./code-layout.ts";
import { codeRuns } from "./code-words.ts";
import { describeSelection } from "./describe-items.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { itemSvg } from "./item-svg.ts";
import { itemsFromText } from "./paste-text.ts";

const parts = (code: string, language: Language) => codeRuns(code, language).filter(({ part }) => part !== "plain").map(({ part, text }) => [part, text]);
const block = (text: string, more: Partial<ElementOf<"code">> = {}) =>
  ({ id: "c", kind: "code", x: 10, y: 20, w: 108, h: 40, z: 0, group: "", locked: false, by: "", text, language: "text", dark: false, fontSize: 10, ...more }) as ElementOf<"code">;

describe("REQ-002: the colours of code (ADR-0144)", () => {
  it.each<[Language, string, [string, string][]]>([
    ["javascript", "const a = `x ${1}` // end", [["keyword", "const"], ["string", "`x ${1}`"], ["comment", "// end"]]],
    ["typescript", "type A = 0x1F | 'b\\'c'", [["keyword", "type"], ["number", "0x1F"], ["string", "'b\\'c'"]]],
    ["python", "def f(): # no\n  return '''a\nb''' + None", [["keyword", "def"], ["comment", "# no"], ["keyword", "return"], ["string", "'''a\nb'''"], ["keyword", "None"]]],
    ["rust", "fn a<'x>(b: &'x str) { 'c' }", [["keyword", "fn"], ["string", "'c'"]]],
    ["sql", "SELECT 1 -- all\nfrom t", [["keyword", "SELECT"], ["number", "1"], ["comment", "-- all"], ["keyword", "from"]]],
    ["html", "<a href=\"b\">it's</a><!-- c -->", [["keyword", "<a"], ["string", "\"b\""], ["keyword", "></a>"], ["comment", "<!-- c -->"]]],
    ["css", "@media { color: #ff0000; margin: 1.5em /* x */ }", [["keyword", "@media"], ["number", "#ff0000"], ["number", "1.5em"], ["comment", "/* x */"]]],
    ["json", "{\"a\": true, \"b\": -1e5} // c", [["string", "\"a\""], ["keyword", "true"], ["string", "\"b\""], ["number", "1e5"]]],
    ["shell", "if true; then # go\necho \"$HOME\"", [["keyword", "if"], ["keyword", "then"], ["comment", "# go"], ["keyword", "echo"], ["string", "\"$HOME\""]]],
    ["text", "const a = 1", []],
  ])("%s", (language, code, expected) => {
    expect(parts(code, language).filter(([, text]) => text !== ">")).toEqual(expected.map(([part, text]) => [part, text === "></a>" ? "</a>" : text]));
  });

  it.each(LANGUAGES)("%s keeps every letter of any text, and has a name", (language) => {
    const text = "a /* b\n`\"'#<x y=\"1 \\ ${2}-- é🙂 //\n";
    expect(codeRuns(text, language).map((run) => run.text).join("")).toBe(text);
    expect(codeRuns("", language)).toEqual([]);
    expect(LANGUAGE_NAMES[language]).not.toBe("");
  });

  it("reads a long line without an end quickly", () => {
    const from = performance.now();
    for (const sign of ["\"", "'", "`", "/*", "<!--", "\\", "1", "a", "'''"]) for (const language of ["python", "typescript", "html", "css"] as const) codeRuns(sign.repeat(10_000 / sign.length), language);
    expect(performance.now() - from).toBeLessThan(1500);
  });
});

describe("REQ-002: the lines of a code block", () => {
  it("breaks at the edge, and counts a tab as two letters", () => {
    // 84 units hold 14 letters of 6.
    const { lines, letter, height } = codeLayout(block("\tabcdefghijklmnop\n\nend"));
    expect(letter).toBe(6);
    expect(lines.map((line) => line.map(({ column, text }) => [column, text]))).toEqual([[[0, "  abcdefghijkl"]], [[0, "mnop"]], [], [[0, "end"]]]);
    expect(height).toBe(4 * 15 + 24);
  });

  it("draws each run in its colour, on a ground that holds every line", () => {
    const [ground, text] = itemSvg(block("if a\n  \"b\"", { language: "javascript", dark: true }), () => 0);
    expect(ground?.attrs).toMatchObject({ fill: CODE_LOOK.dark.ground, height: 54 });
    expect(text?.children?.map(({ text, attrs }) => [text, attrs["x"], attrs["fill"]])).toEqual([["if", 22, CODE_LOOK.dark.keyword], ["\u00a0a", 34, CODE_LOOK.dark.plain], ["\"b\"", 34, CODE_LOOK.dark.string]]);
    expect(itemSvg(block(""), () => 0)).toHaveLength(1);
  });

  it("text between three marks pastes as code", () => {
    expect(itemsFromText("```ts\nlet a = 1;\n\nlet b;\n```\n")).toMatchObject([{ kind: "code", language: "typescript", text: "let a = 1;\n\nlet b;", w: 240, h: 87 }]);
    expect(itemsFromText("```Python\nx\n```")).toMatchObject([{ language: "python" }]);
    expect(itemsFromText("```brainfuck\n+\n```")).toMatchObject([{ kind: "code", language: "text" }]);
    expect(itemsFromText("```\n\n```")).not.toMatchObject([{ kind: "code" }]);
  });

  it("says what it is", () => {
    const item = block("let a", { language: "go" });
    expect(describeSelection([item], [item])).toBe("Code: let a. Go");
  });
});

describe("REQ-002: writing code", () => {
  let h: Harness;
  beforeEach(() => (h = createHarness()));
  const press = (key: string, more: object = {}) => h.textarea()!.fire("keydown", { key, ...more });

  it("Enter starts a line as far in as the last, Tab adds two spaces, and Escape ends", () => {
    h.editor.setTool({ name: "code" });
    h.drag([[300, 300]]);
    const field = h.textarea()!;
    expect(field.maxLength).toBe(10_000);
    field.value = "  if";
    field.selectionStart = field.selectionEnd = 4;
    press("Enter");
    expect(field.value).toBe("  if\n  ");
    press("Tab");
    expect(field.value).toBe("  if\n    ");
    press("Tab", { shiftKey: true });
    expect(field.value).toBe("  if\n  ");
    field.selectionStart = field.selectionEnd = 1;
    press("Tab", { shiftKey: true });
    expect(field.value).toBe("  if\n  ");
    field.maxLength = field.value.length;
    press("Tab");
    expect(field.value).toBe("  if\n  ");
    press("Escape");
    expect(h.textarea()).toBeNull();
    expect(h.items()[0]).toMatchObject({ kind: "code", text: "  if\n  ", w: 420 });
  });

  it("the next block takes the language of the last", () => {
    const id = addItem(h.doc, { kind: "code", x: 0, y: 0, w: 100, h: 20, text: "a" });
    h.editor.select([id]);
    h.editor.style({ language: "sql", dark: true });
    h.editor.setTool({ name: "code" });
    h.drag([[400, 400]]);
    expect(h.items().map((item) => item.kind === "code" && [item.language, item.dark])).toEqual([["sql", true], ["sql", true]]);
  });
});
