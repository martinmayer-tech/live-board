import { describe, expect, it } from "vitest";
import { isStyled, linksIn, parseText, plainText } from "../src/index.ts";

const runs = (text: string) => parseText(text)[0]?.runs;

describe("0000151 req-001-styled-text: marks in the text of an object", () => {
  it("AC-1: reads bold and italic, also inside each other", () => {
    expect(runs("a **b c** d")).toEqual([{ text: "a " }, { text: "b c", bold: true }, { text: " d" }]);
    expect(runs("*so* it")).toEqual([{ text: "so", italic: true }, { text: " it" }]);
    expect(runs("***all***")).toEqual([{ text: "all", bold: true, italic: true }]);
    expect(runs("**big *small* big**")).toEqual([{ text: "big ", bold: true }, { text: "small", bold: true, italic: true }, { text: " big", bold: true }]);
    expect(runs("un**bold**ed")).toEqual([{ text: "un" }, { text: "bold", bold: true }, { text: "ed" }]);
  });

  it.each(["2*3*4", "2 * 3 * 4", "a ** b ** c", "**", "****", "* ", "*", "**open", "5* hotel, 4* hotel", "snake_case_name", "é*é*é", "[x](javascript:alert(1))", "[x](file:///etc)", "", "  "])(
    "AC-1: leaves %j as it is",
    (text) => {
      expect(isStyled(parseText(text))).toBe(false);
      expect(plainText(text)).toBe(text);
    },
  );

  it.each(["**a**", "*a*", "https://a.example", "- a", "1. a", "plain\n- a", "plain **a** plain", "- **a**"])("AC-1: knows that %j needs more than one look", (text) => {
    expect(isStyled(parseText(text))).toBe(true);
  });

  it("AC-2: reads lists with dots and numbers, and how deep they lie", () => {
    const lines = parseText("- one\n* two\n  - in\n\t1) way in\n          - deepest\n12. twelve\n-none\n1.5 litres\n- ");
    expect(lines.map(({ mark, level }) => [mark, level])).toEqual([["•", 0], ["•", 0], ["•", 1], ["1)", 1], ["•", 3], ["12.", 0], ["", 0], ["", 0], ["", 0]]);
    expect(lines[0]?.runs).toEqual([{ text: "one" }]);
    expect(parseText("a\r\nb\rc")).toHaveLength(3);
  });

  it("AC-3: finds web addresses, and names them", () => {
    expect(runs("See https://a.example/x?y=1&z=(2), or [the *plan*](https://b.example/p).")).toEqual([
      { text: "See " }, { text: "https://a.example/x?y=1&z=(2)", href: "https://a.example/x?y=1&z=(2)" }, { text: ", or " },
      { text: "the *plan*", href: "https://b.example/p" }, { text: "." },
    ]);
    expect(runs("(https://a.example/)!")).toEqual([{ text: "(" }, { text: "https://a.example/", href: "https://a.example/" }, { text: ")!" }]);
    expect(runs("**https://a.example**")).toEqual([{ text: "https://a.example", bold: true, href: "https://a.example" }]);
    expect(linksIn("https://a.example [A](https://a.example)\n- [B](HTTP://b.example)")).toEqual([{ href: "https://a.example", name: "https://a.example" }, { href: "HTTP://b.example", name: "B" }]);
  });

  it("AC-3: keeps the brackets that belong to an address", () => {
    const first = (text: string) => linksIn(text)[0]?.href;
    expect(first("(see https://a.example/a_(b)).")).toBe("https://a.example/a_(b)");
    expect(first("https://a.example/a)b")).toBe("https://a.example/a)b");
  });

  it("AC-1: gives the words alone", () => {
    expect(plainText("- **Risk**: *late* [plan](https://a.example)\nnext")).toBe("• Risk: late plan\nnext");
  });

  it("AC-1: stays quick on text that is made to be slow", () => {
    const started = performance.now();
    for (const text of ["**a".repeat(666), "*a ".repeat(666), "[a".repeat(1000), "https://(".repeat(222), "[a](https://".repeat(166), `https://a${")".repeat(1900)}`]) parseText(text);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
