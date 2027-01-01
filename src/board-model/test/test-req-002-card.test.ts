import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { AGENT_KINDS, BoardModelError, STATUSES, addFacts, addItem, changeFacts, fieldsOfKind, listFacts, listItems } from "../src/index.ts";

const card = (extra: object = {}) => {
  const doc = new Y.Doc();
  addItem(doc, { kind: "card", id: "c", x: 0, y: 0, w: 240, h: 120, ...extra });
  return listItems(doc)[0];
};

describe("req-002-cards: a task on the board", () => {
  it("AC-1: holds words, a status, a person, and a day", () => {
    expect(card()).toMatchObject({ kind: "card", text: "", status: "todo", person: "", due: "", fill: "#ffffff" });
    for (const status of STATUSES) expect(card({ status })).toMatchObject({ status });
    expect(card({ text: "Book the room", person: "Ada", due: "2028-02-29" })).toMatchObject({ text: "Book the room", person: "Ada", due: "2028-02-29" });
  });

  it("AC-1: refuses a day that doesn't exist, an unknown status, and hidden letters in a name", () => {
    for (const extra of [{ due: "2027-02-29" }, { due: "2026-13-01" }, { due: "2026-1-1" }, { due: "31.12.2026" }, { due: 5 }, { status: "late" }, { person: "A\u202eda" }, { person: "x".repeat(65) }, { person: 4 }]) {
      expect(() => card(extra), JSON.stringify(extra)).toThrow(BoardModelError);
    }
  });

  it("req-003 AC-3: an agent adds and changes both kinds, and gets a size that fits", () => {
    expect(AGENT_KINDS).toEqual(expect.arrayContaining(["table", "card"]));
    expect(fieldsOfKind("card")).toEqual(expect.arrayContaining(["status", "person", "due"]));
    const doc = new Y.Doc();
    const [table, task, empty] = addFacts(doc, [{ kind: "table", x: 0, y: 0, cells: "a\tb\tc\nd" }, { kind: "card", x: 0, y: 300, text: "Go", due: "2026-12-31" }, { kind: "table", x: 900, y: 0 }]) as [string, string, string];
    expect(listFacts(doc)).toEqual([
      { id: table, kind: "table", x: 0, y: 0, w: 480, h: 72, cells: "a\tb\tc\nd" },
      { id: task, kind: "card", x: 0, y: 300, w: 240, h: 120, text: "Go", due: "2026-12-31" },
      { id: empty, kind: "table", x: 900, y: 0, w: 160, h: 36 },
    ]);
    changeFacts(doc, [{ id: task, status: "done" }, { id: table, cells: "a\tb" }]);
    expect(listFacts(doc)).toEqual(expect.arrayContaining([expect.objectContaining({ id: task, status: "done" }), expect.objectContaining({ id: table, cells: "a\tb" })]));
    expect(() => addFacts(doc, [{ kind: "table", x: 0, y: 0, cells: 5 }])).toThrow("item 1: cells is not valid");
  });
});
