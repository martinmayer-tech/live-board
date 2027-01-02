import { describe, expect, it } from "vitest";
import { rendererPreloads } from "./bundle-report.ts";

describe("req-002-renderers-on-demand: the page preloads no PixiJS renderer", () => {
  it("AC-1: the rule names only a renderer chunk", () => {
    const html = [
      '<script type="module" src="/assets/index-a.js"></script>',
      '<link rel="modulepreload" href="/assets/WebGLRenderer-x.js">',
      '<link rel="modulepreload" href="/assets/react-x.js">',
    ].join("\n");
    expect(rendererPreloads(html)).toEqual(["WebGLRenderer-x.js"]);
  });
});
