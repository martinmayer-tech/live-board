import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const packages = ["agent-mcp", "board-model", "canvas-web", "sync-server"];

interface StrykerConfig {
  testRunner: string;
  coverageAnalysis: string;
  mutate: string[];
  thresholds: { break: number };
}

describe("req-001-mutation-gate: each package runs Stryker with a floor", () => {
  for (const name of packages) {
    it(`AC-1: ${name} has a Stryker config with a break threshold and a mutation script`, () => {
      const config = JSON.parse(read(`../../${name}/stryker.config.json`)) as StrykerConfig;
      expect(config.testRunner).toBe("vitest");
      expect(config.coverageAnalysis).toBe("perTest");
      expect(config.mutate.some((glob) => glob.startsWith("src/"))).toBe(true);
      expect(config.thresholds.break).toBeGreaterThan(0);
      const manifest = JSON.parse(read(`../../${name}/package.json`)) as { scripts: Record<string, string> };
      expect(manifest.scripts.mutation).toContain("stryker run");
    });
  }

  it("AC-1: CI runs a mutation leg per package, and sync-server runs nightly", () => {
    const ci = read("../../../.github/workflows/app-ci.yml");
    expect(ci).toMatch(/\n {2}mutation:\n/);
    expect(ci).toMatch(/package: \[ agent-mcp \]/);
    expect(ci).toMatch(/mutation:[\s\S]*?timeout-minutes: 30/);
    expect(ci).toContain("run mutation");
    const nightly = read("../../../.github/workflows/mutation-nightly.yml");
    expect(nightly).toContain("schedule:");
    expect(nightly).toMatch(/\nconcurrency:\n {2}group: mutation-nightly\n {2}cancel-in-progress: true\n/);
    for (const [workflow, count, job] of [[ci, 6, "mutation"], [ci, 3, "mutation-model"], [nightly, 6, "mutation"]] as const) {
      const listed = new RegExp(`\\n {2}${job}-part:\\n[\\s\\S]*?timeout-minutes: \\d+[\\s\\S]*?part: \\[ (.+) \\]`).exec(workflow)?.[1]?.split(", ") ?? [];
      expect(listed).toEqual(Array.from({ length: count }, (_, i) => String(i + 1)));
      expect(workflow).toContain(`run mutation:part "$PART" ${count}\n`);
      expect(workflow).toMatch(new RegExp(`\\n {2}${job}-score:\\n {4}if: \\$\\{\\{ !cancelled\\(\\) \\}\\}\\n {4}needs: ${job}-part\\n`));
      expect(workflow).toContain(`mutation-parts.ts score ${count}\n`);
    }
  });
});
