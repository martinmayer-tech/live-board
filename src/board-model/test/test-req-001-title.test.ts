import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { rebuildBoard } from "../src/history.ts";
import { MAX_TITLE_LENGTH, META_ROOT, readTitle, setTitle } from "../src/title.ts";

describe("req-001-home-page: the title of a board", () => {
  it("AC-3: holds a clean title of limited length", () => {
    const doc = new Y.Doc();
    expect(readTitle(doc)).toBe("");
    setTitle(doc, "  Plan\n2027\u202e  ");
    expect(readTitle(doc)).toBe("Plan2027");
    setTitle(doc, "x".repeat(MAX_TITLE_LENGTH - 1) + "\u{1f600}");
    expect(readTitle(doc)).toBe("x".repeat(MAX_TITLE_LENGTH - 1));
    setTitle(doc, " ");
    expect(readTitle(doc)).toBe("");
  });

  it("AC-3: writes nothing for the same title", () => {
    const doc = new Y.Doc();
    setTitle(doc, "Plan");
    let updates = 0;
    doc.on("update", () => (updates += 1));
    setTitle(doc, " Plan ");
    expect(updates).toBe(0);
  });

  it("AC-3: reads a bad value as none, and keeps the title through a history reset", () => {
    const doc = new Y.Doc();
    doc.getMap(META_ROOT).set("title", 5);
    expect(readTitle(doc)).toBe("");
    expect(rebuildBoard(doc).getMap(META_ROOT).has("title")).toBe(false);
    setTitle(doc, "Plan");
    expect(readTitle(rebuildBoard(doc))).toBe("Plan");
  });
});
