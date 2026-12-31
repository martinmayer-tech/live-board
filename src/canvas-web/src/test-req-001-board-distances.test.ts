import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const { apps } = JSON.parse(readFileSync(new URL("../../../deploy/proximity/apps.json", import.meta.url), "utf8")) as { apps: { "live-board": { distances: unknown } } };

describe("req-001-board-distances: the service gives the board the distances it had", () => {
  // The proximity repository tests what each distance does.
  it("AC-1: full volume to 300, a fade from 1500 to 2000, and a close at 2400", () => {
    expect(apps["live-board"].distances).toEqual({ reference: 300, fadeStart: 1500, silence: 2000, close: 2400 });
  });
});
