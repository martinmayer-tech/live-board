import { MAX_DELETES_PER_CALL, MAX_ITEMS_PER_CALL, addItem, listItems, listThreads, setPrivate, setTitle, startThread, updateItems } from "board-model";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type * as Y from "yjs";
import { startAgentHarness, waitFor, type AgentHarness } from "./agent-harness.ts";

let harness: AgentHarness;
let person: Y.Doc;
let write: string;
let ada: string;

beforeEach(async () => {
  harness = await startAgentHarness();
  ada = await harness.issuer.token("user-ada");
  person = await harness.join("alpha", ada);
  write = (await harness.issue(ada, "write")).token;
});
afterEach(() => harness.close());

type Json = Record<string, unknown>;
async function call(method: string, path: string, body?: unknown, token = write) {
  const response = await fetch(`${harness.base}/api/v1/boards/alpha/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, json: (text ? JSON.parse(text) : {}) as Json & { items: Json[]; threads: Json[]; thread: Json } };
}
const frame = { kind: "frame", id: "home", x: 0, y: 0, text: "Home" };
const button = { kind: "shape", id: "go", x: 20, y: 20, text: "Go", link: "home", fill: "#2f5bd3" };

describe("req-001-item-routes: agents work with every object", () => {
  it("AC-1: an agent adds linked objects, and people see them", async () => {
    const added = await call("POST", "items", { items: [frame, button, { kind: "note", id: "n", x: 900, y: 0, text: "Why?" }, { kind: "connector", from: "go", to: "n", text: "asks" }] });
    expect(added.status).toBe(201);
    const [home, go, note, line] = added.json.items;
    expect(home).toEqual({ id: expect.any(String) as string, kind: "frame", x: 0, y: 0, w: 800, h: 600, text: "Home" });
    expect(go).toMatchObject({ link: home?.id, w: 160, h: 100 });
    // 0000151 REQ-003 AC-3: the note carries the name of the token.
    expect(note).toMatchObject({ author: expect.stringMatching(/./) as string });
    expect(line).toMatchObject({ kind: "connector", from: go?.id, to: note?.id, text: "asks" });
    expect(await waitFor(() => listItems(person).length === 4, 1000)).toBe(true);
    setTitle(person, "Launch");
    expect(await waitFor(() => false, 200)).toBe(false);
    const read = await call("GET", "items");
    expect([read.json.title, read.json.items.map((item) => item.kind)]).toEqual(["Launch", ["frame", "shape", "note", "connector"]]);
  });

  it("AC-1: one bad object stops the whole call, and the answer names it", async () => {
    const cases: [unknown[], string][] = [
      [[frame, { ...button, link: "nowhere" }], "item 2: link names no item"],
      [[{ kind: "shape", x: 0, y: 0, colour: "#ffffff" }], "item 1: a shape has no field colour"],
      [[{ kind: "shape", x: 0, y: 0, fill: "red" }], "item 1: fill is not valid"],
      [[{ kind: "image", x: 0, y: 0, w: 9, h: 9, picture: "p".repeat(43) }], "item 1: kind is not valid"],
      [[{ kind: "note", x: 0 }], "item 1: it needs x and y"],
      [[{ kind: "note", x: 0, y: 0, by: "someone" }], "item 1: a note has no field by"],
      [[{ kind: "note", x: 0, y: 0, author: "Ada" }], "item 1: a note has no field author"],
      [[frame, frame], "item 2: another item has the same id"],
      [[{ kind: "connector", toX: 5, toY: 5 }], "item 1: fromX is not valid"],
    ];
    for (const [items, detail] of cases) expect(await call("POST", "items", { items })).toEqual({ status: 400, json: { error: "invalid-request", detail } });
    for (const body of [{ items: [] }, { items: [1] }, { items: [{ x: { y: 1 } }] }, {}, { items: Array(MAX_ITEMS_PER_CALL + 1).fill(frame) }]) expect((await call("POST", "items", body)).status).toBe(400);
    expect(listItems(person)).toEqual([]);
  });

  it("AC-1: an agent changes and deletes objects, but a locked one stays", async () => {
    const [first, second] = (await call("POST", "items", { items: [button, { kind: "text", x: 0, y: 300, text: "Old" }].map(({ ...item }) => ({ ...item, link: "" })) })).json.items as { id: string }[];
    const [a, b] = [first?.id as string, second?.id as string];
    const changed = await call("PATCH", "items", { changes: [{ id: a, x: 500 }, { id: b, text: "New", locked: true }] });
    expect(changed.json.items).toMatchObject([{ id: a, x: 500, text: "Go" }, { id: b, text: "New", locked: true }]);
    expect((await call("PATCH", "items", { changes: [{ id: a, x: 0 }, { id: b, text: "Newer" }] })).json.detail).toBe("item 2: the item is locked");
    expect((await call("PATCH", "items", { changes: [{ id: "gone", x: 0 }] })).json.detail).toBe("item 1: id names no item");
    expect((await call("DELETE", `items?ids=${a},${b}`)).json.detail).toBe("an item is locked");
    expect((await call("DELETE", `items?ids=${a},gone`)).status).toBe(404);
    expect(await waitFor(() => listItems(person).length === 2 && listItems(person).some((item) => item.x === 500), 1000)).toBe(true);
    expect((await call("DELETE", `items?ids=${a}`)).status).toBe(204);
    expect(await waitFor(() => listItems(person).length === 1, 1000)).toBe(true);
    for (const query of ["", "?ids=", "?ids=a%20b", `?ids=${Array(MAX_DELETES_PER_CALL + 1).fill("a").join()}`]) expect((await call("DELETE", `items${query}`)).status).toBe(400);
  });

  it("AC-2: an agent reads and writes comments under the name of its token", async () => {
    const [item] = (await call("POST", "items", { items: [button].map((one) => ({ ...one, link: "" })) })).json.items as { id: string }[];
    const pinned = await call("POST", "comments", { on: item?.id, text: "Too blue" });
    expect(pinned).toMatchObject({ status: 201, json: { thread: { on: item?.id, x: 160, y: 0, resolved: false, messages: [{ author: "agent", text: "Too blue" }] } } });
    const { id } = pinned.json.thread as { id: string };
    expect((await call("POST", "comments", { x: 5, y: 6, text: "Here" })).json.thread).toMatchObject({ x: 5, y: 6 });
    expect((await call("POST", "comments", { thread: id, text: "Or not" })).json.thread.messages).toHaveLength(2);
    expect((await call("PATCH", `comments/${id}`, { resolved: true })).status).toBe(204);
    expect(await waitFor(() => listThreads(person).some((thread) => thread.resolved), 1000)).toBe(true);
    startThread(person, { x: 0, y: 0, on: "" }, { id: "user-ada", name: "Ada" }, "Mine", 1000);
    await waitFor(() => false, 200);
    const { threads } = (await call("GET", "comments")).json;
    expect(threads.map((thread) => thread.resolved)).toEqual([false, true, false]);
    expect(threads[0]).toMatchObject({ messages: [{ author: "Ada", text: "Mine", at: "1970-01-01T00:00:01.000Z" }] });
    expect(JSON.stringify(threads)).not.toContain("user-ada");
    for (const [path, body] of [["comments", { thread: "gone", text: "x" }], ["comments", { on: "gone", text: "x" }]] as const) expect((await call("POST", path, body)).status).toBe(404);
    expect((await call("PATCH", "comments/gone", { resolved: true })).status).toBe(404);
    for (const body of [{ x: 0, y: 0, text: " " }, { x: 0, text: "a" }, { thread: id, on: "a", text: "a" }]) expect((await call("POST", "comments", body)).status).toBe(400);
  });

  it("AC-2: a comment on a connector rests at its middle", async () => {
    const line = (await call("POST", "items", { items: [{ kind: "connector", fromX: 0, fromY: 0, toX: 100, toY: 0 }] })).json.items[0];
    expect((await call("POST", "comments", { on: line?.id, text: "Why?" })).json.thread).toMatchObject({ x: 50, y: 0 });
  });

  it("AC-3: no agent reads what people write in private", async () => {
    addItem(person, { kind: "note", x: 0, y: 0, text: "Open" });
    const secret = addItem(person, { kind: "note", x: 300, y: 0, text: "Secret" });
    setPrivate(person, true);
    const round = [...person.getMap("session").values()].find((value) => typeof value === "string") as string;
    updateItems(person, new Map([[secret, { by: `${round}_someone` }]]));
    await waitFor(() => false, 200);
    expect((await call("GET", "items")).json.items.map((item) => item.text)).toEqual(["Open"]);
    expect(((await call("GET", "notes")).json.notes as Json[]).map((note) => note.text)).toEqual(["Open"]);
    expect((await call("PATCH", "items", { changes: [{ id: secret, x: 1 }] })).status).toBe(404);
    setPrivate(person, false);
    await waitFor(() => false, 200);
    expect((await call("GET", "items")).json.items).toHaveLength(2);
  });

  it("AC-3: a read token writes nothing, and other callers get nothing", async () => {
    const read = (await harness.issue(ada, "read")).token;
    expect((await call("GET", "items", undefined, read)).json).toEqual({ title: "", items: [] });
    for (const [method, path, body] of [["POST", "items", { items: [frame] }], ["PATCH", "items", {}], ["DELETE", "items?ids=a", undefined], ["POST", "comments", {}], ["PATCH", "comments/a", {}]] as const) {
      expect(await call(method, path, body, read)).toMatchObject({ status: 403, json: { error: "read-only" } });
    }
    expect((await call("GET", "items", undefined, ada)).status).toBe(401);
    expect([(await call("PUT", "items", {})).status, (await call("GET", "items/a")).status, (await call("DELETE", "comments/a")).status]).toEqual([405, 404, 405]);
  });
});
