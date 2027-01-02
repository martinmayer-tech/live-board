import { describe, expect, it } from "vitest";
import { MAX_WORDS_LENGTH, PRESENCE_MAX_BYTES, readPresence, stampPresence, visibleWords } from "../src/index.ts";

const ada = { id: "u", name: "Ada" };
const stamp = (more: object) => stampPresence({ cursor: { x: 1, y: 2 }, ...more }, ada);

describe("req-003-presence-extras: selection, words, and reactions in the presence", () => {
  const good = { area: { x: -5, y: 6, w: 100, h: 50 }, words: "over here", reaction: { stamp: "🎉", at: 3 } };

  it("AC-1: the server passes them on, and a page reads them", () => {
    const stamped = stamp({ ...good, more: 1, reaction: { ...good.reaction, more: 1 } });
    expect(stamped).toMatchObject(good);
    expect(stamped).not.toHaveProperty("more");
    expect(stamped?.reaction).toEqual(good.reaction);
    expect(readPresence(stamped)).toEqual(stamped);
  });

  it("AC-2: a bad value stays out, and the rest stays", () => {
    const bad = [
      { area: { x: 0, y: 0, w: 0, h: 1 } }, { area: 5 }, { words: 5 }, { words: "" }, { words: " \u200b\n" }, { reaction: null }, { reaction: "🎉" },
      { reaction: { stamp: "<b>", at: 1 } }, { reaction: { stamp: "🐙🐙", at: 1 } }, { reaction: { stamp: "🎉" } }, { reaction: { stamp: "🎉", at: 1.5 } }, { reaction: { stamp: "🎉", at: "1" } },
    ];
    for (const more of bad) {
      expect(Object.keys(stamp(more) ?? {})).toEqual(["user", "cursor"]);
      expect(Object.keys(readPresence({ ...stamp({}), ...more }) ?? {})).toEqual(["user", "cursor"]);
    }
  });

  it("AC-2: words lose hidden characters, and get cut to the limit", () => {
    expect(visibleWords(" a\u202eb\u0007 ")).toBe("ab");
    expect(stamp({ words: "x".repeat(500) })?.words).toHaveLength(MAX_WORDS_LENGTH);
    // A cut never leaves half of an emoji.
    expect(visibleWords(`${"x".repeat(MAX_WORDS_LENGTH - 1)}🎉`)).toBe("x".repeat(MAX_WORDS_LENGTH - 1));
  });

  it("AC-2: the largest presence of a page fits the limit of the server", () => {
    const wide = { x: -123456789.123456, y: -123456789.123456, w: 123456789.123456, h: 123456789.123456 };
    const state = { cursor: { x: wide.x, y: wide.y }, view: wide, area: wide, words: "語".repeat(MAX_WORDS_LENGTH), reaction: good.reaction };
    expect(new TextEncoder().encode(JSON.stringify(state)).length).toBeLessThan(PRESENCE_MAX_BYTES);
  });
});
