import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (component: string) => new URL(`../../${component}/src/`, import.meta.url);

describe("0000144 REQ-002: one place for each shared limit", () => {
  it.each(["sync-server", "agent-mcp", "canvas-web"])("AC-2: %s takes the patterns of ids from board-model", (component) => {
    const files = readdirSync(source(component)).filter((name) => /\.tsx?$/.test(name) && !name.includes(".test."));
    expect(files.length).toBeGreaterThan(3);
    // `CODE` in the client of agent-mcp is the name of an error, not the id of a board.
    const copies = files.flatMap((name) =>
      readFileSync(new URL(name, source(component)), "utf8")
        .split("\n")
        .filter((line) => /a-z0-9-\]\{1,64\}|A-Za-z0-9_-\]\{1,64\}/.test(line) && !line.startsWith("const CODE = ")),
    );
    expect(copies).toEqual([]);
  });
});
