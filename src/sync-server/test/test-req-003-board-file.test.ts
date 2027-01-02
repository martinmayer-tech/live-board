import { addItem, authorMark, itemsFromJson, readSession, setPrivate, setTitle } from "board-model";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createFlakyStore } from "./flaky-store.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";

describe("req-003-board-file: members read a board for a backup", () => {
  const flaky = createFlakyStore();
  let harness: AgentHarness;
  let ada: string;
  let bo: string;
  beforeEach(async () => {
    harness = await startAgentHarness({ store: flaky.store });
    [ada, bo] = [await harness.issuer.token("user-ada"), await harness.issuer.token("user-bo")];
  });
  afterEach(() => harness.close());

  const read = async (token: string, board = "plan", init: RequestInit = {}) => {
    const response = await fetch(`${harness.base}/api/v1/boards/${board}/file`, { headers: { Authorization: `Bearer ${token}` }, ...init });
    return { status: response.status, text: await response.text() };
  };

  it("AC-3: gives the name and the objects of an open board to a member, and to nobody else", async () => {
    const doc = await harness.join("plan", ada);
    doc.transact(() => {
      setTitle(doc, "Plan");
      addItem(doc, { kind: "note", x: 1, y: 2, w: 200, h: 120, text: "Hello", named: "user-bo" });
    });
    await vi.waitFor(async () => expect((await read(ada)).text).toContain("Hello"));
    const { status, text } = await read(ada);
    expect([status, (JSON.parse(text) as { title: string }).title, itemsFromJson(text)?.length]).toEqual([200, "Plan", 1]);
    // A file leaves the board, so it names nobody.
    expect(text).not.toContain("user-bo");
    expect([await read(bo), await read(ada, "other"), await read("bad")]).toEqual([
      { status: 403, text: '{"error":"not-a-member"}' }, { status: 403, text: '{"error":"not-a-member"}' }, { status: 401, text: '{"error":"unauthorised"}' },
    ]);
    expect((await read(ada, "plan", { method: "POST", headers: { Authorization: `Bearer ${ada}` } })).status).toBe(405);
  });

  it("AC-3: leaves out what someone writes in private, and reads a board that nobody has open", async () => {
    const doc = await harness.join("plan", ada);
    addItem(doc, { kind: "note", x: 0, y: 0, w: 200, h: 120, text: "Before" });
    setPrivate(doc, true);
    addItem(doc, { kind: "note", x: 0, y: 0, w: 200, h: 120, text: "Secret", by: authorMark(readSession(doc).round, "user-ada") });
    addItem(doc, { kind: "note", x: 0, y: 0, w: 200, h: 120, text: "After" });
    await vi.waitFor(async () => expect((await read(ada)).text).toContain("After"));
    expect((await read(ada)).text).not.toContain("Secret");
    await harness.admit(ada, "blank");
    expect(JSON.parse((await read(ada, "blank")).text)).toMatchObject({ title: "", items: [] });
    const kept = new Y.Doc();
    addItem(kept, { kind: "text", x: 0, y: 0, w: 200, h: 40, text: "Kept" });
    flaky.states.set("board:blank", Y.encodeStateAsUpdate(kept));
    expect(itemsFromJson((await read(ada, "blank")).text)).toMatchObject([{ kind: "text", text: "Kept" }]);
    flaky.setFailing(true);
    expect((await read(ada, "blank")).status).toBe(503);
    flaky.setFailing(false);
  });

  it("AC-3: a person reads 60 boards in a minute at most", async () => {
    await harness.admit(ada, "plan");
    const answers = await Promise.all(Array.from({ length: 62 }, () => read(ada)));
    expect(answers.filter(({ status }) => status === 429)).toHaveLength(2);
  });
});
