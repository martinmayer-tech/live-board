import { randomUUID } from "node:crypto";
import { createNote, listNotes } from "board-model";
import pg from "pg";
import pino from "pino";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createSyncServer } from "../src/server.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { createMemoryVersions, expiredVersions, MAX_NAMED_VERSIONS, VERSION_EVERY_MS, type VersionStore } from "../src/versions.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { visitBoard } from "./board-visit.ts";
import { createFlakyStore } from "./flaky-store.ts";

const PAGE = "http://localhost:5173";
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const MINUTE = 60_000;
const NOON = Date.parse("2026-12-31T12:00:00Z");
const [ADA, BO] = [{ userId: "ada", name: "Ada" }, { userId: "bo", name: "Bo" }];
const bytes = (text: string) => new Uint8Array(Buffer.from(text));

describe("req-001-versions: which automatic versions stay", () => {
  const at = (minutesAgo: number) => ({ id: String(minutesAgo), createdAt: new Date(NOON - minutesAgo * MINUTE) });
  const kept = (minutes: number[]) => {
    const all = minutes.map(at);
    const expired = new Set(expiredVersions(all));
    return all.filter(({ id }) => !expired.has(id)).map(({ id }) => Number(id));
  };

  it("AC-2: the newest 6, then the last of each hour", () => {
    // Every five minutes for four hours, up to noon. 12:00 is an hour of its own.
    expect(kept(Array.from({ length: 48 }, (_, i) => i * 5))).toEqual([0, 5, 10, 15, 20, 25, 65, 125, 185]);
  });

  it("AC-2: the last of each of 12 hours and 14 days with work, however long ago", () => {
    const day = 24 * 60;
    const hours = kept(Array.from({ length: 40 }, (_, i) => i * 60));
    expect(hours.slice(0, 12)).toEqual(Array.from({ length: 12 }, (_, i) => i * 60));
    expect(hours.slice(12)).toEqual([13 * 60, 37 * 60]);
    expect(kept(Array.from({ length: 40 }, (_, i) => i * 7 * day))).toEqual(Array.from({ length: 14 }, (_, i) => i * 7 * day));
  });

  it("AC-2: a burst never pushes out the days before", () => {
    const burst = Array.from({ length: 500 }, (_, i) => i / 100);
    expect(kept([...burst, 3 * 24 * 60])).toContain(3 * 24 * 60);
    expect(kept(burst)).toHaveLength(6);
  });
});

describe("req-001-versions: the memory store", () => {
  contract(() => Promise.resolve(createMemoryVersions()));

  it("AC-1: keeps a state once in five minutes of work", async () => {
    const store = createMemoryVersions();
    for (const minutes of [0, 1, 4.9, 5, 9, 10.1]) store.keep("b", bytes(String(minutes)), new Date(NOON + minutes * MINUTE));
    const list = await store.list("b");
    expect(await Promise.all(list.map(async ({ id }) => Buffer.from((await store.state("b", id)) ?? []).toString()))).toEqual(["10.1", "5", "0"]);
    expect(list[0]).toEqual({ id: expect.any(String) as string, name: "", authorId: null, author: "", createdAt: new Date(NOON + 10.1 * MINUTE) });
  });
});

/** The same criteria run against each store. */
function contract(open: () => Promise<VersionStore>): void {
  let store: VersionStore;
  beforeAll(async () => {
    store = await open();
  });
  const add = async (board: string, name: string, author = ADA) => {
    const added = await store.add(board, bytes(name), name, author);
    if (added === "full") throw new Error("full");
    return added;
  };

  it("AC-3: keeps a named version for its own board", async () => {
    const board = `board:${randomUUID()}`;
    const added = await add(board, "Plan A");
    expect(added).toMatchObject({ name: "Plan A", authorId: "ada", author: "Ada" });
    expect(await store.list(board)).toEqual([added]);
    expect(Buffer.from((await store.state(board, added.id)) ?? []).toString()).toBe("Plan A");
    expect([await store.state("board:other", added.id), await store.list("board:other"), await store.state(board, randomUUID())]).toEqual([null, [], null]);
  });

  it("AC-3: names an automatic version, and names one again", async () => {
    const board = `board:${randomUUID()}`;
    const { id } = await add(board, "");
    expect(await store.remove(board, id)).toBe(false);
    expect(await store.rename(board, id, "Good", BO)).toBe("done");
    expect(await store.rename(board, id, "Better", ADA)).toBe("done");
    expect(await store.list(board)).toMatchObject([{ id, name: "Better", authorId: "ada", author: "Ada" }]);
    expect(await store.rename(board, randomUUID(), "x", ADA)).toBe("not-found");
    expect(await store.rename("board:other", id, "x", ADA)).toBe("not-found");
  });

  it("AC-3: deletes a named version, for its author or for anyone", async () => {
    const board = `board:${randomUUID()}`;
    const [one, two] = [await add(board, "one"), await add(board, "two")];
    expect(await store.remove(board, one.id, "bo")).toBe(false);
    expect(await store.remove("board:other", one.id)).toBe(false);
    expect(await store.remove(board, one.id, "ada")).toBe(true);
    expect(await store.remove(board, two.id)).toBe(true);
    expect(await store.remove(board, two.id)).toBe(false);
    expect(await store.list(board)).toEqual([]);
  });

  it("AC-2: holds 30 names, and automatic versions past them", async () => {
    const board = `board:${randomUUID()}`;
    for (let i = 0; i < MAX_NAMED_VERSIONS; i++) await add(board, `v${i}`);
    expect(await store.add(board, bytes("x"), "more", ADA)).toBe("full");
    const { id } = await add(board, "");
    expect(await store.rename(board, id, "more", ADA)).toBe("full");
    const [named] = (await store.list(board)).filter(({ name }) => name);
    expect(await store.rename(board, named?.id ?? "", "again", ADA)).toBe("done");
    expect(await store.list(board)).toHaveLength(MAX_NAMED_VERSIONS + 1);
  });
}

describe.skipIf(ADMIN_URL === undefined)("req-001-versions: the PostgreSQL store", () => {
  const database = `versions_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(ADMIN_URL ?? "postgres://unused");
  const query = async (connectionString: string | undefined, sql: string, values: unknown[] = []) => {
    const client = new pg.Client({ connectionString });
    await client.connect();
    return client.query(sql, values).finally(() => client.end());
  };
  let store: Promise<BoardStore> | undefined;
  const open = () =>
    (store ??= (async () => {
      await query(ADMIN_URL, `CREATE DATABASE ${database}`);
      url.pathname = `/${database}`;
      return openBoardStore(url.toString(), pino({ level: "silent" }));
    })());
  afterAll(async () => {
    await (await store)?.close();
    await query(ADMIN_URL, `DROP DATABASE IF EXISTS ${database}`);
  });
  contract(async () => (await open()).versions as VersionStore);

  const contents = async (board: string) => {
    const { versions } = await open();
    const list = (await versions?.list(board)) ?? [];
    return Promise.all(list.map(async ({ id }) => Buffer.from((await versions?.state(board, id)) ?? []).toString()));
  };
  /** Moves the board and its versions into the past, as time does. */
  const wait = async (board: string, ms: number) => {
    await query(url.toString(), "UPDATE board_documents SET updated_at = updated_at - $2 * interval '1 millisecond' WHERE name = $1", [board, ms]);
    await query(url.toString(), "UPDATE board_versions SET created_at = created_at - $2 * interval '1 millisecond' WHERE board = $1", [board, ms]);
  };

  it("AC-1: a store keeps the state that it replaces, once in five minutes of work", async () => {
    const boards = await open();
    const board = "board:auto";
    await boards.store(board, bytes("a"));
    expect(await contents(board)).toEqual([]);
    await boards.store(board, bytes("b"));
    await boards.store(board, bytes("c"));
    expect(await contents(board)).toEqual(["a"]);
    await wait(board, VERSION_EVERY_MS + 1000);
    // The state from the end of the last visit is what the next one could destroy.
    await boards.store(board, bytes("d"));
    expect(await contents(board)).toEqual(["a"]);
    await boards.store(board, bytes("e"));
    expect(await contents(board)).toEqual(["d", "a"]);
    expect(Buffer.from((await boards.fetch(board)) ?? []).toString()).toBe("e");
  });

  it("AC-1: the last state of an earlier visit stays", async () => {
    const boards = await open();
    const board = "board:visit";
    await boards.store(board, bytes("start"));
    await boards.store(board, bytes("draft"));
    await query(url.toString(), "UPDATE board_versions SET created_at = created_at - interval '6 minutes' WHERE board = $1", [board]);
    await wait(board, 24 * 60 * MINUTE);
    await boards.store(board, bytes("empty"));
    expect(await contents(board)).toEqual(["draft", "start"]);
  });

  it("AC-2: a store trims the automatic versions, and leaves the names", async () => {
    const boards = await open();
    const board = "board:trim";
    await boards.store(board, bytes("a"));
    await query(url.toString(), "INSERT INTO board_versions (board, name, state, created_at) SELECT $1, CASE WHEN i % 10 = 0 THEN 'n' || i ELSE '' END, 'x', now() - i * interval '1 minute' - interval '40 days' FROM generate_series(1, 60) AS i", [board]);
    await boards.store(board, bytes("b"));
    const list = (await boards.versions?.list(board)) ?? [];
    expect(list.filter(({ name }) => name)).toHaveLength(6);
    expect(list.filter(({ name }) => !name).length).toBeLessThanOrEqual(6 + 3 + 2);
  });

  it("AC-2: a deleted board loses its versions with its contents", async () => {
    const boards = await open();
    const board = "board:gone";
    await boards.members.open(board, ADA);
    await boards.store(board, bytes("a"));
    await boards.versions?.add(board, bytes("a"), "kept", ADA);
    await boards.members.deleteBoard(board, "ada");
    await boards.purge?.(new Date(Date.now() + MINUTE));
    expect(await boards.versions?.list(board)).toEqual([]);
  });
});

describe("req-002-version-routes: who does what", () => {
  let h: AgentHarness;
  afterEach(() => h.close());
  const call = (token: string | undefined, method = "GET", { id = "", board = "alpha", body, origin = PAGE }: { id?: string; board?: string; body?: unknown; origin?: string } = {}) =>
    fetch(`${h.base}/api/v1/boards/${board}/versions${id && `/${id}`}`, {
      method,
      headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const refusal = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];
  type Listed = { id: string; name: string; author: string; createdAt: string; canDelete: boolean };
  const list = async (token: string) => ((await (await call(token)).json()) as { versions: Listed[] }).versions;

  /** A board with one note, which Ada owns, and Bo is a member of. */
  async function start() {
    h = await startAgentHarness();
    const [ada, bo, eve] = await Promise.all(["user-ada", "user-bo", "user-eve"].map((name) => h.issuer.token(name)));
    const visit = await visitBoard(h, "alpha", ada as string);
    createNote(visit.doc, { x: 1, y: 1, text: "first" });
    await h.admit(bo as string);
    await vi.waitFor(async () => expect(listNotes((await visitBoard(h, "alpha", ada as string)).doc)).toHaveLength(1));
    return { ada: ada as string, bo: bo as string, eve: eve as string, visit };
  }

  it("AC-1: a member keeps the board as it is now, and reads it back", async () => {
    const { ada, bo } = await start();
    const added = await call(ada, "POST", { body: { name: " Plan\u202e A " } });
    expect(added.status).toBe(201);
    const version = (await added.json()) as Listed;
    expect(version).toMatchObject({ name: "Plan A", canDelete: true });
    expect(await list(bo)).toEqual([{ ...version, canDelete: false }]);
    const got = await call(bo, "GET", { id: version.id });
    expect([got.status, got.headers.get("content-type"), got.headers.get("cache-control"), got.headers.get("x-content-type-options")]).toEqual([200, "application/octet-stream", "no-store", "nosniff"]);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(await got.arrayBuffer()));
    expect(listNotes(doc).map(({ text }) => text)).toEqual(["first"]);
  });

  it("AC-2: a member names and deletes their own, and the owner deletes any", async () => {
    const { ada, bo } = await start();
    const make = async (token: string, name?: string) => ((await (await call(token, "POST", { body: name === undefined ? {} : { name } })).json()) as Listed).id;
    const [mine, theirs, plain] = [await make(bo, "bo's"), await make(ada, "ada's"), await make(bo)];
    expect(await refusal(await call(bo, "DELETE", { id: theirs }))).toEqual([404, "not-found"]);
    expect(await refusal(await call(ada, "DELETE", { id: plain }))).toEqual([404, "not-found"]);
    expect((await call(ada, "DELETE", { id: mine })).status).toBe(204);
    expect((await call(bo, "POST", { id: plain, body: { name: "Good" } })).status).toBe(204);
    expect((await list(bo)).map(({ name, canDelete }) => [name, canDelete])).toEqual([["Good", true], ["ada's", false]]);
    expect((await call(bo, "DELETE", { id: plain })).status).toBe(204);
    for (const body of [{ name: " " }, {}, { name: 5 }, { name: "a", more: 1 }]) expect(await refusal(await call(bo, "POST", { id: theirs, body }))).toEqual([400, "invalid-request"]);
    expect(await refusal(await call(bo, "POST", { id: randomUUID(), body: { name: "a" } }))).toEqual([404, "not-found"]);
    expect(await refusal(await call(bo, "GET", { id: randomUUID() }))).toEqual([404, "not-found"]);
  });

  it("AC-3: a viewer reads and changes nothing, and a stranger does neither", async () => {
    const { ada, bo, eve } = await start();
    const { id } = (await (await call(ada, "POST", { body: { name: "a" } })).json()) as Listed;
    await h.members.setRole("board:alpha", "user-bo", "viewer");
    expect([(await call(bo)).status, (await call(bo, "GET", { id })).status]).toEqual([200, 200]);
    expect((await list(bo))[0]?.canDelete).toBe(false);
    const writes = [["POST", { body: {} }], ["POST", { id, body: { name: "b" } }], ["DELETE", { id }]] as const;
    for (const [method, options] of writes) expect(await refusal(await call(bo, method, options))).toEqual([403, "read-only"]);
    const { token } = await h.issue(ada, "write");
    for (const [method, options] of [["GET", {}], ["GET", { id }], ...writes] as const) {
      expect(await refusal(await call(eve, method, options))).toEqual([403, "not-a-member"]);
      expect(await refusal(await call(undefined, method, options))).toEqual([401, "unauthorised"]);
      expect(await refusal(await call(token, method, options))).toEqual([401, "unauthorised"]);
      expect(await refusal(await call(ada, method, { ...options, origin: "https://evil.example" }))).toEqual([403, "origin-not-allowed"]);
    }
    expect(await refusal(await call(ada, "DELETE"))).toEqual([405, "method-not-allowed"]);
    expect(await refusal(await call(ada, "PUT", { id }))).toEqual([405, "method-not-allowed"]);
    expect((await call(undefined, "OPTIONS")).status).toBe(204);
  });

  it("AC-3: caps the requests of one person, and the names of one board", async () => {
    const { ada, bo } = await start();
    const answers = await Promise.all(Array.from({ length: MAX_NAMED_VERSIONS + 1 }, (_, i) => call(ada, "POST", { body: { name: `v${i}` } })));
    expect(answers.filter(({ status }) => status === 201)).toHaveLength(MAX_NAMED_VERSIONS);
    expect(await refusal(answers.find(({ status }) => status !== 201) as Response)).toEqual([409, "too-many-versions"]);
    const { id } = (await (await call(ada, "POST", { body: {} })).json()) as Listed;
    expect(await refusal(await call(ada, "POST", { id, body: { name: "x" } }))).toEqual([409, "too-many-versions"]);
    const reads = await Promise.all(Array.from({ length: 61 }, () => call(bo)));
    expect(reads.filter(({ status }) => status === 429)).toHaveLength(1);
  });

  it("AC-1: a board without a state has nothing to keep", async () => {
    h = await startAgentHarness();
    const ada = await h.issuer.token("user-ada");
    await h.admit(ada, "blank");
    expect(await refusal(await call(ada, "POST", { board: "blank", body: {} }))).toEqual([404, "not-found"]);
  });

  it("AC-3: answers 503 without a store for versions, and while the database is down", async () => {
    const flaky = createFlakyStore();
    h = await startAgentHarness({ store: flaky.store });
    const ada = await h.issuer.token("user-ada");
    await h.admit(ada);
    expect(await refusal(await call(ada))).toEqual([503, "versions-off"]);
    await h.close();
    const versions = { ...createMemoryVersions(), list: () => Promise.reject(new Error("down")) };
    h = await startAgentHarness({ store: { ...createFlakyStore().store, versions } });
    const again = await h.issuer.token("user-ada");
    await h.admit(again);
    expect(await refusal(await call(again))).toEqual([503, "auth-unavailable"]);
  });

  it("AC-1: with auth off, anyone keeps, names, and deletes", async () => {
    h = await startAgentHarness();
    const server = createSyncServer({ port: 0, auth: { disabled: true }, logger: pino({ level: "silent" }), storeDebounceMs: 20 });
    await server.listen();
    const base = `http://127.0.0.1:${server.port}`;
    const visit = await visitBoard({ server, base } as AgentHarness, "open", "");
    createNote(visit.doc, { x: 1, y: 1, text: "one" });
    const versions = async () => ((await (await fetch(`${base}/api/v1/boards/open/versions`)).json()) as { versions: Listed[] }).versions;
    await new Promise((resolve) => setTimeout(resolve, 100));
    createNote(visit.doc, { x: 1, y: 1, text: "two" });
    // The second store keeps the state that it replaces.
    await vi.waitFor(async () => expect(await versions()).toMatchObject([{ name: "", author: "", canDelete: false }]));
    const id = (await versions())[0]?.id ?? "";
    const send = (method: string, body?: object) => fetch(`${base}/api/v1/boards/open/versions/${id}`, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    expect((await send("POST", { name: "a" })).status).toBe(204);
    expect((await versions())[0]?.canDelete).toBe(true);
    expect((await send("DELETE")).status).toBe(204);
    visit.leave();
    await server.destroy();
  });
});
