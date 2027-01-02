import { describe, expect, it } from "vitest";
import { CHUNK_LIMIT_BYTES, oversizeChunks } from "./bundle-report.ts";

describe("req-001-chunk-groups: the build splits its libraries under a size limit", () => {
  it("AC-1: only a chunk over 500 000 bytes counts as too large", () => {
    expect(CHUNK_LIMIT_BYTES).toBe(500_000);
    const sizes = [499_999, 500_000, 500_001].map((bytes) => ({ name: `c${bytes}.js`, bytes }));
    expect(oversizeChunks(sizes)).toEqual(["c500001.js"]);
  });
});
