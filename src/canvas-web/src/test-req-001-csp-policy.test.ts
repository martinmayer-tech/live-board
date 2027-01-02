import { PLAYER_ORIGINS } from "./known-players.ts";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, requireTls } from "./csp.ts";

/** Splits the policy into a map of directive name to its sources. */
function directives(policy: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) map.set(name, sources);
  }
  return map;
}

describe("req-001-csp-policy: the policy names known origins only", () => {
  it("AC-1: lists the sync and sign-in origins", () => {
    const policy = directives(
      contentSecurityPolicy({
        syncUrl: "wss://sync.example.com/board",
        oidcAuthority: "https://id.example.com/realms/w",
      }),
    );
    expect(policy.get("connect-src")).toEqual(["'self'", "wss://sync.example.com", "https://sync.example.com", "https://id.example.com"]);
    expect(policy.get("frame-src")).toEqual(["'self'", "https://id.example.com", ...PLAYER_ORIGINS]);
    expect(policy.get("form-action")).toEqual(["'self'", "https://id.example.com"]);
    expect(policy.get("script-src")).toEqual(["'self'"]);
    expect(policy.get("default-src")).toEqual(["'self'"]);
  });

  it("AC-2: falls back to port 1234 on any host and no frames", () => {
    const policy = directives(contentSecurityPolicy({}, "off"));
    expect(policy.get("connect-src")).toEqual(["'self'", "ws://*:1234", "wss://*:1234", "http://*:1234", "https://*:1234"]);
    expect(policy.get("frame-src")).toEqual(["'none'"]);
    expect(policy.get("form-action")).toEqual(["'self'"]);
  });

  it("AC-3: holds no unsafe source and no plugins", () => {
    for (const input of [{}, { syncUrl: "ws://127.0.0.1:1234", oidcAuthority: "http://localhost:8080/realms/w" }]) {
      const text = contentSecurityPolicy(input);
      expect(text).not.toContain("'unsafe-");
      expect(directives(text).get("object-src")).toEqual(["'none'"]);
      expect(directives(text).get("base-uri")).toEqual(["'self'"]);
    }
  });

  it("refuses a sync URL that does not parse", () => {
    expect(() => contentSecurityPolicy({ syncUrl: "not a url" })).toThrow();
  });
});

describe("0000150 req-004-web-headers: a page for other computers needs TLS", () => {
  it("AC-2: refuses a plain address of another computer, and names it", () => {
    expect(() => requireTls({ syncUrl: "ws://sync.example.com" })).toThrow("syncUrl needs https: or wss: for sync.example.com");
    expect(() => requireTls({ syncUrl: "wss://sync.example.com", oidcAuthority: "http://localhost.example.com/realms/x" })).toThrow("oidcAuthority");
    expect(() => requireTls({ syncUrl: "ws://192.168.1.5:1234" })).toThrow("192.168.1.5");
  });

  it("AC-2: takes TLS anywhere, and plain addresses on this computer", () => {
    expect(() => requireTls({ syncUrl: "wss://sync.example.com", oidcAuthority: "https://auth.example.com/realms/x", proximityUrl: undefined })).not.toThrow();
    for (const host of ["localhost:1234", "127.0.0.1:1234", "[::1]:1234", "board.localhost"]) expect(() => requireTls({ syncUrl: `ws://${host}` })).not.toThrow();
  });
});
