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
    expect(ci).toMatch(/package: \[ agent-mcp, board-model \]/);
    expect(ci).toMatch(/mutation:[\s\S]*?timeout-minutes: 30/);
    expect(ci).toContain("run mutation");
    const nightly = read("../../../.github/workflows/mutation-nightly.yml");
    expect(nightly).toContain("schedule:");
    expect(nightly).toMatch(/\nconcurrency:\n {2}group: mutation-nightly\n {2}cancel-in-progress: true\n/);
    for (const [workflow, count] of [[ci, 3], [nightly, 6]] as const) {
      const listed = /\n {2}mutation-part:\n[\s\S]*?timeout-minutes: \d+[\s\S]*?part: \[ (.+) \]/.exec(workflow)?.[1]?.split(", ") ?? [];
      expect(listed).toEqual(Array.from({ length: count }, (_, i) => String(i + 1)));
      expect(workflow).toContain(`run mutation:part "$PART" ${count}\n`);
      expect(workflow).toMatch(/\n {2}mutation-score:\n {4}if: \$\{\{ !cancelled\(\) \}\}\n {4}needs: mutation-part\n/);
      expect(workflow).toContain(`mutation-parts.ts score ${count}\n`);
    }
  });
});
