import { randomUUID } from "node:crypto";
import { deleteMessage, listThreads, reply, startThread, type Author } from "board-model";
import pg from "pg";
import pino from "pino";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createMemoryMembership } from "../src/membership.ts";
import { createMemoryFollowers, createMemoryNotices, createNoticeWatch, MAX_NOTICES, reached, type Notice, type NoticeStore } from "../src/notices.ts";
import { createSyncServer } from "../src/server.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { visitBoard } from "./board-visit.ts";
import { createFlakyStore, logLines } from "./flaky-store.ts";

const PAGE = "http://localhost:5173";
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const PIN = { x: 0, y: 0, on: "" };
const person = (id: string): Author => ({ id, name: id.toUpperCase() });

describe("0000153 REQ-002: whom a message reaches (ADR-0137)", () => {
  it("AC-1 and AC-2: the people that it names, and those who wrote before it", () => {
    const doc = new Y.Doc();
    const id = startThread(doc, PIN, person("ada"), "one", 1);
    reply(doc, id, person("bo"), "two", 2);
    reply(doc, id, person("ada"), "three @BO @CY", 3, [person("bo"), person("cy"), person("ada")]);
    reply(doc, id, person("dee"), "four", 4);
    const [thread] = listThreads(doc);
    const reach = thread?.messages.map((message) => [...reached(thread, message)]);
    expect(reach).toEqual([[], [["ada", "answer"]], [["bo", "mention"], ["cy", "mention"]], [["ada", "answer"], ["bo", "answer"]]]);
  });
});

describe("0000153 REQ-002: the watch of a board", () => {
  const setup = async () => {
    const [store, members, { stream, lines }] = [createMemoryNotices(), createMemoryMembership(), logLines()];
    for (const id of ["ada", "bo"]) {
      await members.open("b", { userId: id, name: id });
      const hash = Buffer.from(id);
      await members.createInvite("b", hash, new Date(Date.now() + 1000));
      await members.acceptInvite("b", hash, { userId: id, name: id });
    }
    const watch = createNoticeWatch({ store, members, followers: createMemoryFollowers(), logger: pino({}, stream) });
    const doc = new Y.Doc();
    const old = startThread(doc, PIN, person("ada"), "old", 1);
    watch.follow(doc);
    const say = async (by: string, text: string, to: string[] = [], sender = by) => {
      reply(doc, old, person(by), text, Date.now(), to.map(person));
      watch.changed("b", doc, { userId: sender, name: `The real ${sender}` });
      await watch.idle();
    };
    return { store, members, watch, doc, old, say, lines };
  };

  it("AC-1: takes the name of the writer from the connection, and leaves out strangers", async () => {
    const { store, say, old } = await setup();
    await say("ada", `@BO ${"x".repeat(300)}`, ["bo", "stranger"]);
    const [notice, more] = await store.list("bo");
    expect(more).toBeUndefined();
    expect(notice).toMatchObject({ board: "b", thread: old, kind: "mention", author: "The real ada" });
    expect([notice?.words.length, notice?.words.at(-1)]).toEqual([200, "…"]);
    expect([await store.list("stranger"), await store.list("ada")]).toEqual([[], []]);
    await say("ada", `${"x".repeat(198)}😀!`, ["bo"]);
    expect((await store.list("bo"))[0]?.words).toBe(`${"x".repeat(198)}…`);
  });

  it("AC-1: writes nothing for words in the name of someone else, or without a sender", async () => {
    const { store, say, watch, doc, old } = await setup();
    await say("bo", "@ADA send money", ["ada"], "eve");
    reply(doc, old, person("bo"), "again", 2, [person("ada")]);
    watch.changed("b", doc, undefined);
    watch.changed("b", doc, { userId: "bo", name: "Bo" });
    watch.changed("b", new Y.Doc(), { userId: "bo", name: "Bo" });
    await watch.idle();
    expect(await store.list("ada")).toEqual([]);
  });

  it("AC-3: a deleted message takes its notice along, and an old one gives none", async () => {
    const { store, say, watch, doc, old } = await setup();
    await say("bo", "hello");
    expect(await store.list("ada")).toMatchObject([{ kind: "answer", words: "hello" }]);
    deleteMessage(doc, old, listThreads(doc)[0]?.messages[1]?.id ?? "");
    watch.changed("b", doc, { userId: "bo", name: "Bo" });
    await watch.idle();
    expect(await store.list("ada")).toEqual([]);
  });

  it("AC-1: one change gives notices for its newest 20 messages", async () => {
    const { store, watch, doc, old } = await setup();
    for (let i = 0; i < 25; i++) reply(doc, old, person("bo"), String(i), i + 2);
    watch.changed("b", doc, { userId: "bo", name: "Bo" });
    await watch.idle();
    expect((await store.list("ada")).map(({ words }) => Number(words))).toEqual(Array.from({ length: 20 }, (_, i) => 24 - i));
  });

  it("AC-1: goes on after a store that failed", async () => {
    const { store, say, lines } = await setup();
    const failure = vi.spyOn(store, "add").mockRejectedValueOnce(new Error("database down"));
    await say("bo", "lost");
    failure.mockRestore();
    await say("bo", "kept");
    expect((await store.list("ada")).map(({ words }) => words)).toEqual(["kept"]);
    expect(lines).toMatchObject([{ msg: "notices not written", reason: "database down" }]);
  });
});

/** The same criteria run against each store. */
function contract(open: () => Promise<NoticeStore>): void {
  let store: NoticeStore;
  beforeAll(async () => {
    store = await open();
  });
  const notice = (userId: string, message: string, more: Partial<Notice> = {}): Notice => ({ board: "board:a", userId, message, thread: "t", kind: "mention", author: "Ada", words: message, createdAt: new Date(1_000_000), ...more });
  const left = async (userId: string) => (await store.list(userId)).map(({ message }) => message);

  it("AC-3: lists the newest first, and keeps each once", async () => {
    const user = randomUUID();
    await store.add([notice(user, "m1"), notice(user, "m2", { createdAt: new Date(2_000_000), kind: "answer" })]);
    await store.add([notice(user, "m1", { words: "again" })]);
    expect(await store.list(user)).toEqual([notice(user, "m2", { createdAt: new Date(2_000_000), kind: "answer" }), notice(user, "m1")]);
  });

  it("AC-3: clears a thread, a board, or all, for one person", async () => {
    const [user, other] = [randomUUID(), randomUUID()];
    const fill = () => store.add([user, other].flatMap((id) => [notice(id, "x4", { board: "board:b" }), notice(id, "x3", { board: "board:b", thread: "u" }), notice(id, "x2", { thread: "u" }), notice(id, "x1")]));
    await fill();
    await store.clear(user, "board:b", "u");
    expect((await left(user)).sort()).toEqual(["x1", "x2", "x4"]);
    await store.clear(user, "board:a");
    expect(await left(user)).toEqual(["x4"]);
    await store.clear(user);
    expect([await left(user), (await left(other)).length]).toEqual([[], 4]);
    await store.drop("board:b", ["x3", "x1"]);
    expect((await left(other)).sort()).toEqual(["x1", "x2", "x4"]);
  });

  it("AC-3: holds 100 for each person, and lets old ones go", async () => {
    const user = randomUUID();
    await store.add(Array.from({ length: MAX_NOTICES + 5 }, (_, i) => notice(user, `n${i}`, { createdAt: new Date(3_000_000 + i) })));
    const all = await left(user);
    expect([all.length, all[0], all.at(-1)]).toEqual([MAX_NOTICES, `n${MAX_NOTICES + 4}`, "n5"]);
    await store.expire(new Date(3_000_000 + MAX_NOTICES));
    expect(await left(user)).toEqual([4, 3, 2, 1, 0].map((i) => `n${MAX_NOTICES + i}`));
  });
}

describe("0000153 REQ-002: the memory store", () => contract(() => Promise.resolve(createMemoryNotices())));

describe.skipIf(ADMIN_URL === undefined)("0000153 REQ-002: the PostgreSQL store", () => {
  const database = `notices_${randomUUID().replaceAll("-", "")}`;
  const query = async (sql: string) => {
    const client = new pg.Client({ connectionString: ADMIN_URL });
    await client.connect();
    return client.query(sql).finally(() => client.end());
  };
  let store: BoardStore | undefined;
  afterAll(async () => {
    await store?.close();
    await query(`DROP DATABASE IF EXISTS ${database}`);
  });
  contract(async () => {
    await query(`CREATE DATABASE ${database}`);
    const url = new URL(ADMIN_URL ?? "postgres://unused");
    url.pathname = `/${database}`;
    store = await openBoardStore(url.toString(), pino({ level: "silent" }));
    return store.notices as NoticeStore;
  });
});

describe("0000153 REQ-002: the routes", () => {
  let harness: AgentHarness;
  let ada: string;
  let bo: string;
  beforeEach(async () => {
    harness = await startAgentHarness();
    [ada, bo] = [await harness.issuer.token("user-ada"), await harness.issuer.token("user-bo")];
    await harness.admit(ada);
    await harness.admit(bo);
  });
  afterEach(() => harness.close());
  const call = (token: string, method = "GET", query = "", headers: Record<string, string> = {}) => fetch(`${harness.base}/api/v1/notices${query}`, { method, headers: { Authorization: `Bearer ${token}`, ...headers } });
  const notices = async (token: string) => ((await (await call(token)).json()) as { notices: Record<string, string>[] }).notices;

  it("AC-1 to AC-3: a comment on an open board reaches a member, who clears it", async () => {
    const visit = await visitBoard(harness, "alpha", ada);
    const thread = startThread(visit.doc, PIN, { id: "user-ada", name: "Ada" }, "@Bo look", Date.now(), [{ id: "user-bo", name: "Bo" }]);
    await expect.poll(() => notices(bo)).toMatchObject([{ board: "alpha", title: "", thread, kind: "mention", words: "@Bo look" }]);
    expect(Object.keys((await notices(bo))[0] ?? {}).sort()).toEqual(["at", "author", "board", "kind", "message", "thread", "title", "words"]);
    expect(await notices(ada)).toEqual([]);
    expect((await call(ada, "DELETE")).status).toBe(204);
    expect(await notices(bo)).toHaveLength(1);
    expect((await call(bo, "DELETE", `?board=alpha&thread=${thread}`)).status).toBe(204);
    expect(await notices(bo)).toEqual([]);
    visit.leave();
  });

  it("AC-2: an answer from an agent reaches the person whom it answers", async () => {
    const visit = await visitBoard(harness, "alpha", ada);
    const thread = startThread(visit.doc, PIN, { id: "user-ada", name: "Ada" }, "What next?", Date.now());
    const { token } = await harness.issue(ada, "write");
    const answer = () => fetch(`${harness.base}/api/v1/boards/alpha/comments`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ thread, text: "A test" }) });
    await expect.poll(async () => (await answer()).status).toBe(201);
    await expect.poll(async () => (await notices(ada))[0]).toMatchObject({ kind: "answer", author: "agent", words: "A test" });
    visit.leave();
  });

  it("AC-3: a person who left the board hears no more of it", async () => {
    const visit = await visitBoard(harness, "alpha", ada);
    startThread(visit.doc, PIN, { id: "user-ada", name: "Ada" }, "@Bo", Date.now(), [{ id: "user-bo", name: "Bo" }]);
    await expect.poll(async () => (await notices(bo)).length).toBe(1);
    await harness.members.remove("board:alpha", "user-bo");
    expect(await notices(bo)).toEqual([]);
    visit.leave();
  });

  it("AC-3: refuses what isn't a request of a signed-in person", async () => {
    const { token } = await harness.issue(ada, "read");
    const status = async (...args: Parameters<typeof call>) => (await call(...args)).status;
    expect([await status(token), await status("x"), await status(ada, "POST"), await status(ada, "GET", "", { Origin: "http://evil.test" })]).toEqual([401, 401, 405, 403]);
    for (const query of ["?board=Not%20one", "?thread=t", "?board=a&thread=%20"]) expect(await status(ada, "DELETE", query)).toBe(400);
    const preflight = await call(ada, "OPTIONS", "", { Origin: PAGE });
    expect([preflight.status, preflight.headers.get("access-control-allow-methods")]).toEqual([204, "GET, POST, DELETE"]);
  });

  it("AC-3: says 503 while the records are out of reach, and 429 past the limit", async () => {
    const flaky = createFlakyStore();
    const store: BoardStore = { ...flaky.store, notices: createMemoryNotices() };
    const down = await startAgentHarness({ store });
    const token = await down.issuer.token("user-ada");
    const ask = (method = "GET") => fetch(`${down.base}/api/v1/notices`, { method, headers: { Authorization: `Bearer ${token}` } });
    expect((await ask()).status).toBe(200);
    flaky.setFailing(true);
    expect((await ask()).status).toBe(503);
    (store.notices as NoticeStore).clear = () => Promise.reject(new Error("database down"));
    expect((await ask("DELETE")).status).toBe(503);
    const statuses = await Promise.all(Array.from({ length: 130 }, async () => (await ask()).status));
    expect(statuses).toContain(429);
    await down.close();
  });

  it("AC-3: with sign-in off there are no notices", async () => {
    const server = createSyncServer({ port: 0, logger: pino({ level: "silent" }), auth: { disabled: true } });
    await server.listen();
    expect((await fetch(`http://127.0.0.1:${server.port}/api/v1/notices`)).status).toBe(503);
    await server.destroy();
  });
});
