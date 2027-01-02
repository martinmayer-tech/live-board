import { describe, expect, it } from "vitest";
import { LIVEKIT_LIMIT_BYTES, oversizeChunks, staticImports } from "./bundle-report.ts";

describe("req-002-voice-on-demand: the page fetches LiveKit only for voice", () => {
  it("AC-1: only the LiveKit chunk may pass the common limit, up to its own", () => {
    expect(LIVEKIT_LIMIT_BYTES).toBe(650_000);
    const sizes = [
      { name: "livekit-client.esm-a.js", bytes: 650_000 },
      { name: "livekit-client.esm-b.js", bytes: 650_001 },
      { name: "index-livekit-client.js", bytes: 500_001 },
    ];
    expect(oversizeChunks(sizes)).toEqual(["livekit-client.esm-b.js", "index-livekit-client.js"]);
  });

  it("AC-1: the rule tells a static import from a dynamic one", () => {
    const script = `import{a}from"./react-x.js";import "./sync-x.js";import*as b from './auth-x.js';const c=()=>import("./livekit-client-x.js")`;
    expect(staticImports(script)).toEqual(["react-x.js", "sync-x.js", "auth-x.js"]);
  });
});
