import { describe, expect, it } from "vitest";
import { MAX_CSV_ROWS, readCsv, writeCsv } from "../src/index.ts";

describe("req-001-csv: rows of a spreadsheet come in and go out", () => {
  it("AC-1: reads commas, semicolons, and tabs, with and without quotes", () => {
    expect(readCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(readCsv("a;b,c;d\r\n1;2;3\r\n")).toEqual([["a", "b,c", "d"], ["1", "2", "3"]]);
    expect(readCsv("a\tb\r1\t2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(readCsv('"x, ""y""" ,"two\r\nlines\rhere"\n z , "q"')).toEqual([['x, "y"', "two\nlines\nhere"], ["z", "q"]]);
    expect(readCsv('"a,b,c";d\n1;2')).toEqual([["a,b,c", "d"], ["1", "2"]]);
    expect(readCsv('5" pipe,ok')).toEqual([['5" pipe', "ok"]]);
    expect(readCsv("\ufeffa,b")).toEqual([["a", "b"]]);
    expect(readCsv("sep=;\na,b;c")).toEqual([["a,b", "c"]]);
    expect(readCsv("\ufeffSEP=,\r\na;b;c,d")).toEqual([["a;b;c", "d"]]);
  });

  it("AC-1: only the first row chooses the sign, and only the start of a text or a cell holds a mark", () => {
    expect(readCsv("a,b\r1;2;3,4")).toEqual([["a", "b"], ["1;2;3", "4"]]);
    expect(readCsv("a,b\nsep=;\nc;d")).toEqual([["a", "b"], ["sep=;", ""], ["c;d", ""]]);
    expect(readCsv("a\ufeffb,c")).toEqual([["a\ufeffb", "c"]]);
    expect(readCsv("it'=x,y")).toEqual([["it'=x", "y"]]);
    expect(writeCsv([["a=b", "-12.34", "-1.2.3"]])).toBe("\ufeffa=b,-12.34,'-1.2.3\r\n");
  });

  it("AC-1: leaves blank rows out, fills short ones, and stops at the limit", () => {
    expect(readCsv("a,b,c\n\n ,,\n1\n")).toEqual([["a", "b", "c"], ["1", "", ""]]);
    expect([readCsv(""), readCsv(" \n\n"), readCsv("one")]).toEqual([[], [], [["one"]]]);
    expect(readCsv("x\n".repeat(MAX_CSV_ROWS + 5))).toHaveLength(MAX_CSV_ROWS);
    expect(readCsv("x\n".repeat(MAX_CSV_ROWS - 1) + "last")).toHaveLength(MAX_CSV_ROWS);
    expect(readCsv('a,"never ends\nhere')).toEqual([["a", "never ends\nhere"]]);
  });

  it("AC-2: writes what it reads, and no spreadsheet runs a cell", () => {
    const rows = [["a", 'say "hi"', "1,5"], ["two\nlines", "x;y", " edge "], ["tab\there", "", "-3.5"]];
    expect(writeCsv(rows)).toBe('\ufeffa,"say ""hi""","1,5"\r\n"two\nlines","x;y"," edge "\r\n"tab\there",,-3.5\r\n');
    expect(readCsv(writeCsv(rows))).toEqual([["a", 'say "hi"', "1,5"], ["two\nlines", "x;y", "edge"], ["tab\there", "", "-3.5"]]);
    const risky = [["=1+1", "+1", "@a", "- item", "-1+2", "-12"]];
    expect(writeCsv(risky)).toBe("\ufeff'=1+1,'+1,'@a,'- item,'-1+2,-12\r\n");
    expect(readCsv(writeCsv(risky))).toEqual(risky);
    expect(readCsv("'quoted',x")).toEqual([["'quoted'", "x"]]);
  });
});
