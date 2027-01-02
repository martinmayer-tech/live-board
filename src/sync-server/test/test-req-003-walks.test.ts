import { randomUUID } from "node:crypto";
import pg from "pg";
import pino from "pino";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { createSyncServer } from "../src/server.ts";
import { MAX_SOUND_BYTES, MAX_WALKS, createMemoryWalks, soundType, type WalkStore } from "../src/walks.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";

const PAGE = "http://localhost:5173";
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const WEBM = Buffer.concat([Buffer.from("\x1aE\xdf\xa3", "latin1"), Buffer.from("a voice")]);
const TRACK = { ms: 1000, steps: [[0, 0, 0, 100, 100], [500, 10, 10, 100, 100, 5, 5]] };

describe("0000162 REQ-003: the type of a sound", () => {
  it("AC-1: reads the type from the bytes", () => {
    const type = (text: string) => soundType(Buffer.from(text, "latin1"));
    expect([soundType(WEBM), type("OggSxx"), type("\0\0\0\x1cftypiso5")]).toEqual(["audio/webm", "audio/ogg", "audio/mp4"]);
    expect([type("<html>"), type(""), type("ftypiso5"), type("RIFF1234WAVE")]).toEqual([undefined, undefined, undefined, undefined]);
  });
});

/** The same criteria run against each store. */
function contract(open: () => Promise<WalkStore>): void {
  let store: WalkStore;
  beforeAll(async () => {
    store = await open();
  });
  const walk = (title: string, authorId = "ada") => ({ id: randomUUID(), title, authorId, author: "Ada", ms: 1000 });

  it("AC-1 and AC-2: keeps a walk of one board, and its sound once", async () => {
    const board = `board:${randomUUID()}`;
    const first = walk("First");
    expect(await store.add(board, first, TRACK)).toBe(true);
    expect(await store.list(board)).toEqual([{ ...first, hasSound: false, createdAt: expect.any(Date) as Date }]);
    expect(await store.track(board, first.id)).toEqual(TRACK);
    expect([await store.sound(board, first.id), await store.track("board:other", first.id), await store.track(board, randomUUID())]).toEqual([null, null, null]);
    const sound = { type: "audio/webm", bytes: WEBM };
    expect(await store.setSound(board, first.id, "eve", sound)).toBe(false);
    expect(await store.setSound("board:other", first.id, "ada", sound)).toBe(false);
    expect(await store.setSound(board, first.id, "ada", sound)).toBe(true);
    expect(await store.setSound(board, first.id, "ada", sound)).toBe(false);
    expect(await store.sound(board, first.id)).toEqual(sound);
    const second = walk("Second");
    await new Promise((resolve) => setTimeout(resolve, 2));
    await store.add(board, second, TRACK);
    expect((await store.list(board)).map(({ title, hasSound }) => [title, hasSound])).toEqual([["Second", false], ["First", true]]);
  });

  it("AC-3: only the author deletes a walk, unless nobody is named", async () => {
    const board = `board:${randomUUID()}`;
    const [mine, other] = [walk("Mine"), walk("Other")];
    for (const each of [mine, other]) await store.add(board, each, TRACK);
    expect([await store.remove(board, mine.id, "eve"), await store.remove("board:other", mine.id), await store.remove(board, mine.id, "ada"), await store.remove(board, mine.id), await store.remove(board, other.id)]).toEqual([false, false, true, false, true]);
    expect(await store.list(board)).toEqual([]);
  });

  it("AC-1: holds a fixed number for each board", async () => {
    const board = `board:${randomUUID()}`;
    const added = [];
    for (let i = 0; i <= MAX_WALKS; i++) added.push(await store.add(board, walk(String(i)), TRACK));
    expect(added.filter(Boolean)).toHaveLength(MAX_WALKS);
    expect(added.at(-1)).toBe(false);
  });
}

describe("0000162 REQ-003: the memory store of walks", () => {
  contract(() => Promise.resolve(createMemoryWalks()));
});

describe.skipIf(ADMIN_URL === undefined)("0000162 REQ-003: the PostgreSQL store of walks", () => {
  const database = `walks_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(ADMIN_URL ?? "postgres://unused");
  const admin = async (sql: string) => {
    const client = new pg.Client({ connectionString: ADMIN_URL });
    await client.connect();
    await client.query(sql).finally(() => client.end());
  };
  let store: BoardStore | undefined;
  const open = async () => {
    if (store) return store;
    await admin(`CREATE DATABASE ${database}`);
    url.pathname = `/${database}`;
    store = await openBoardStore(url.toString(), pino({ level: "silent" }));
    return store;
  };
  afterAll(async () => {
    await store?.close();
    await admin(`DROP DATABASE IF EXISTS ${database}`);
  });
  contract(async () => (await open()).walks as WalkStore);

  it("AC-3: a board that is gone for good takes its walks along", async () => {
    const opened = await open();
    const { walks, members } = opened;
    const id = randomUUID();
    await members.open("board:gone", { userId: "ada", name: "Ada" });
    await walks?.add("board:gone", { id, title: "x", authorId: "ada", author: "Ada", ms: 1 }, { ms: 1, steps: [[0, 0, 0, 1, 1]] });
    await members.deleteBoard("board:gone", "ada");
    await opened.purge?.(new Date(Date.now() + 1000));
    expect(await walks?.track("board:gone", id)).toBeNull();
  });
});

describe("0000162 REQ-003: the routes of walks", () => {
  let h: AgentHarness;
  afterEach(() => h.close());
  const call = (token: string | undefined, method: string, path = "", body?: unknown, { origin = PAGE, board = "alpha" } = {}) =>
    fetch(`${h.base}/api/v1/boards/${board}/walks${path}`, {
      method,
      headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !(body instanceof Uint8Array) ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: body instanceof Uint8Array ? body : JSON.stringify(body) } : {}),
    });
  const answer = async (response: Promise<Response>) => {
    const got = await response;
    return [got.status, got.status === 204 ? "" : ((await got.json()) as { error: string }).error];
  };
  const record = async (token: string, title = "A walk") => ((await (await call(token, "POST", "", { title, track: TRACK })).json()) as { id: string }).id;
  const sound = new Uint8Array(WEBM);

  it("AC-1 and AC-2: a member records a walk with a voice, and plays it", async () => {
    h = await startAgentHarness();
    const ada = await h.issuer.token("user-ada");
    await h.admit(ada);
    const id = await record(ada, " The plan ");
    expect((await call(ada, "POST", `/${id}/sound`, sound)).status).toBe(204);
    const { walks } = (await (await call(ada, "GET")).json()) as { walks: Record<string, unknown>[] };
    expect(walks).toEqual([{ id, title: "The plan", author: expect.any(String) as string, ms: 1000, hasSound: true, createdAt: expect.any(String) as string, mayDelete: true }]);
    expect(await (await call(ada, "GET", `/${id}`)).json()).toEqual({ track: TRACK });
    const got = await call(ada, "GET", `/${id}/sound`);
    expect(Buffer.from(await got.arrayBuffer())).toEqual(WEBM);
    expect(["content-type", "x-content-type-options", "content-security-policy", "cache-control"].map((name) => got.headers.get(name))).toEqual(["audio/webm", "nosniff", "default-src 'none'; sandbox", "private, no-store"]);
    expect(await answer(call(ada, "POST", `/${id}/sound`, sound))).toEqual([404, "not-found"]);
  });

  it("AC-2 and AC-3: a viewer plays and changes nothing, and a member deletes only their own", async () => {
    h = await startAgentHarness();
    const [ada, bob, vic, eve] = await Promise.all(["ada", "bob", "vic", "eve"].map((name) => h.issuer.token(`user-${name}`)));
    await h.admit(ada as string);
    await h.admit(bob as string);
    await h.admit(vic as string);
    await h.members.setRole("board:alpha", "user-vic", "viewer");
    const [id, other] = [await record(ada as string), await record(bob as string)];
    expect((await call(vic, "GET", `/${id}`)).status).toBe(200);
    expect(await answer(call(vic, "POST", "", { title: "x", track: TRACK }))).toEqual([403, "read-only"]);
    expect(await answer(call(vic, "DELETE", `/${id}`))).toEqual([403, "read-only"]);
    expect(await answer(call(bob, "POST", `/${id}/sound`, sound))).toEqual([404, "not-found"]);
    expect(await answer(call(bob, "DELETE", `/${id}`))).toEqual([404, "not-found"]);
    const list = (await (await call(bob, "GET")).json()) as { walks: { id: string; mayDelete: boolean }[] };
    expect(Object.fromEntries(list.walks.map((walk) => [walk.id, walk.mayDelete]))).toEqual({ [id]: false, [other]: true });
    expect((await call(ada, "DELETE", `/${other}`)).status).toBe(204);
    for (const [method, path] of [["GET", ""], ["GET", `/${id}`], ["GET", `/${id}/sound`], ["DELETE", `/${id}`]] as const) {
      expect(await answer(call(eve, method, path))).toEqual([403, "not-a-member"]);
      expect(await answer(call(undefined, method, path))).toEqual([401, "unauthorised"]);
      expect(await answer(call(ada, method, path, undefined, { origin: "https://evil.example" }))).toEqual([403, "origin-not-allowed"]);
    }
    const { token } = await h.issue(ada as string, "write");
    expect(await answer(call(token, "GET"))).toEqual([401, "unauthorised"]);
  });

  it("AC-1: refuses what no page sends", async () => {
    h = await startAgentHarness();
    const ada = await h.issuer.token("user-ada");
    await h.admit(ada);
    const id = await record(ada);
    for (const body of [{ title: "x" }, { title: " ", track: TRACK }, { title: 4, track: TRACK }, { title: "x", track: { ms: 1, steps: [] } }]) expect(await answer(call(ada, "POST", "", body))).toEqual([400, "invalid-request"]);
    expect(await answer(call(ada, "POST", "", { title: "x".repeat(600_000), track: TRACK }))).toEqual([413, "body-too-large"]);
    expect(await answer(call(ada, "POST", `/${id}/sound`, new Uint8Array(Buffer.from("<html>"))))).toEqual([415, "unsupported-media-type"]);
    expect(await answer(call(ada, "POST", `/${id}/sound`, new Uint8Array(MAX_SOUND_BYTES + 1)))).toEqual([413, "body-too-large"]);
    expect(await answer(call(ada, "GET", `/${id}/sound`))).toEqual([404, "not-found"]);
    expect(await answer(call(ada, "GET", `/${randomUUID()}`))).toEqual([404, "not-found"]);
    for (const [method, path] of [["DELETE", ""], ["POST", `/${id}`], ["DELETE", `/${id}/sound`]] as const) expect(await answer(call(ada, method, path))).toEqual([405, "method-not-allowed"]);
    expect((await call(undefined, "OPTIONS")).status).toBe(204);
    expect((await call(ada, "GET", "/not-an-id")).status).toBe(404);
  });

  it("AC-1: caps the walks of a board, and the changes of one person in a minute", async () => {
    h = await startAgentHarness();
    const [ada, bob] = [await h.issuer.token("user-ada"), await h.issuer.token("user-bob")];
    await h.admit(ada);
    await h.admit(bob);
    for (let i = 0; i < MAX_WALKS; i++) await record(ada);
    expect(await answer(call(bob, "POST", "", { title: "x", track: TRACK }))).toEqual([409, "too-many-walks"]);
    expect((await call(ada, "POST", "", { title: "x", track: TRACK })).status).toBe(429);
    expect((await call(ada, "GET")).status).toBe(200);
  });

  it("AC-2: with sign-in off, everyone records and plays", async () => {
    h = await startAgentHarness();
    const server = createSyncServer({ port: 0, logger: pino({ level: "silent" }), auth: { disabled: true } });
    await server.listen();
    const url = `http://127.0.0.1:${server.port}/api/v1/boards/alpha/walks`;
    const added = await fetch(url, { method: "POST", headers: { Origin: PAGE, "Content-Type": "application/json" }, body: JSON.stringify({ title: "x", track: TRACK }) });
    const { id } = (await added.json()) as { id: string };
    expect((await fetch(`${url}/${id}`, { method: "DELETE", headers: { Origin: PAGE } })).status).toBe(204);
    await server.destroy();
  });
});
