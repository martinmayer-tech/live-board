import { rmSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { CHUNK_LIMIT_BYTES, oversizeChunks, type Chunk } from "./bundle-report.ts";
import { builtChunks, productionBuild } from "./production-build.ts";

let outDir = "";
const builtOnce = async (): Promise<Chunk[]> => {
  outDir ||= await productionBuild();
  return builtChunks(outDir);
};

afterAll(() => rmSync(outDir, { recursive: true, force: true }));

describe("req-001-chunk-groups: the build splits its libraries under a size limit", () => {
  it("AC-1: only a chunk over 500 000 bytes counts as too large", () => {
    expect(CHUNK_LIMIT_BYTES).toBe(500_000);
    const sizes = [499_999, 500_000, 500_001].map((bytes) => ({ name: `c${bytes}.js`, bytes }));
    expect(oversizeChunks(sizes)).toEqual(["c500001.js"]);
  });

  it("AC-2: the build holds one chunk each for react, sync, and auth", { timeout: 120_000 }, async () => {
    const chunks = await builtOnce();
    for (const group of ["react", "sync", "auth"]) {
      expect(chunks.filter((chunk) => chunk.name.startsWith(`${group}-`)), group).toHaveLength(1);
    }
  });

  it("AC-3: no built chunk passes the limit", { timeout: 120_000 }, async () => {
    const chunks = await builtOnce();
    console.log(chunks.map((chunk) => `${chunk.name} ${chunk.bytes}`).join("\n"));
    expect(chunks.length).toBeGreaterThan(0);
    expect(oversizeChunks(chunks)).toEqual([]);
  });
});
