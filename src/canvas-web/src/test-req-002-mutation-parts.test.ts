import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mutatedFiles, scoreOf, splitFiles, type Report } from "../../../.github/scripts/mutation-parts.ts";

const config = JSON.parse(readFileSync(new URL("../stryker.config.json", import.meta.url), "utf8")) as { mutate: string[] };
const report = (file: string, ...states: string[]): Report => ({ files: { [file]: { mutants: states.map((status) => ({ status })) } } });

describe("0000142 REQ-002: the mutation run in parts", () => {
  it("AC-1: each file that the config mutates falls in one part", () => {
    const files = mutatedFiles(config.mutate);
    const names = files.map(({ name }) => name);
    expect(names).toContain("src/board-editor.ts");
    for (const left of ["src/board-view.ts", "src/test-req-001-gestures.test.ts"]) expect(names).not.toContain(left);
    const split = splitFiles(files, 3);
    expect(split.flat().sort()).toEqual([...names].sort());
    expect(split.every((part) => part.length > 0)).toBe(true);
    expect(splitFiles([...files].reverse(), 3)).toEqual(split);
  });

  it("AC-1: the parts hold about as much text each", () => {
    const sized = [["a", 5], ["b", 4], ["c", 3], ["d", 3], ["e", 1]].map(([name, size]) => ({ name: String(name), size: Number(size) }));
    expect(splitFiles(sized, 2)).toEqual([["a", "d"], ["b", "c", "e"]]);
  });

  it("AC-2: one score covers all parts, and leaves out mutants that Stryker leaves out", () => {
    const reports = [report("a.ts", "Killed", "Timeout", "Survived", "CompileError"), report("b.ts", "NoCoverage", "RuntimeError", "Ignored")];
    expect(scoreOf(reports, [["a.ts"], ["b.ts"]])).toBe(50);
  });

  it("AC-3: an empty, unfinished, or wrong part fails", () => {
    expect(() => scoreOf([{ files: {} }], [["a.ts"]])).toThrow("Part 1 holds no mutants");
    expect(() => scoreOf([report("a.ts", "Killed", "Pending")], [["a.ts"]])).toThrow("did not finish");
    expect(() => scoreOf([report("a.ts", "Killed"), report("a.ts", "Killed")], [["a.ts"], ["b.ts"]])).toThrow("belongs to another part");
  });
});
