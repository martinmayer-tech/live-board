import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("req-002-csp-board: nginx refuses framing", () => {
  it("AC-3: sends frame-ancestors 'none' on every response", () => {
    const config = readFileSync(new URL("../nginx.conf", import.meta.url), "utf8");
    // The header sits at server level with `always`, so error responses carry it too.
    const server = config.slice(0, config.indexOf("location"));
    expect(server).toMatch(/add_header\s+Content-Security-Policy\s+"frame-ancestors 'none'"\s+always;/);
  });

  it("0000150 REQ-004 AC-1: every response names its type, leaks no address, and asks for the microphone at most", () => {
    const config = readFileSync(new URL("../nginx.conf", import.meta.url), "utf8");
    const server = config.slice(0, config.indexOf("  location"));
    expect(server).toMatch(/add_header X-Content-Type-Options "nosniff" always;/);
    expect(server).toMatch(/add_header Referrer-Policy "same-origin" always;/);
    expect(server).toMatch(/add_header Permissions-Policy "microphone=\(self\), camera=\(\), geolocation=\(\)" always;/);
    // A header inside a location would drop all of those above it.
    expect(config.slice(config.indexOf("  location"))).not.toContain("add_header");
    expect(config).toMatch(/default "no-cache";/);
  });
});
