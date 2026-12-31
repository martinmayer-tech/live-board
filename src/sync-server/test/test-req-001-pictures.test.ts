import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import pino from "pino";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { MAX_BOARD_PICTURE_BYTES, MAX_PICTURE_BYTES, createMemoryPictures, pictureId, pictureType, type PictureStore } from "../src/pictures.ts";
import { createSyncServer } from "../src/server.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { createFlakyStore } from "./flaky-store.ts";

const PAGE = "http://localhost:5173";
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.from("rest of the picture")]);

describe("req-001-pictures: the type of a picture", () => {
  it("AC-2: reads the type from the bytes", () => {
    const type = (start: string) => pictureType(Buffer.from(`${start}xxxx`, "latin1"));
    expect([pictureType(PNG), type("\xff\xd8\xff"), type("GIF87a"), type("GIF89a"), type("RIFF1234WEBP")]).toEqual(["image/png", "image/jpeg", "image/gif", "image/gif", "image/webp"]);
    expect([type("<svg>"), type("GIF88a"), type("RIFF1234WAVE"), type("xxxx1234WEBP"), pictureType(Buffer.alloc(0))]).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

/** The same criteria run against each store. */
function contract(open: () => Promise<PictureStore>): void {
  let store: PictureStore;
  beforeAll(async () => {
    store = await open();
  });

  it("AC-1: keeps a picture for its own board, once", async () => {
    const [board, bytes] = [`board:${randomUUID()}`, randomBytes(50)];
    const id = pictureId(bytes);
    expect(await store.add(board, id, { type: "image/png", bytes })).toBe(true);
    expect(await store.add(board, id, { type: "image/png", bytes })).toBe(true);
    expect(await store.get(board, id)).toEqual({ type: "image/png", bytes });
    expect([await store.get("board:other", id), await store.get(board, "x")]).toEqual([null, null]);
  });
}

describe("req-001-pictures: the memory store", () => {
  contract(() => Promise.resolve(createMemoryPictures()));

  it("AC-3: refuses a picture past the limit of a board, but not one that it has", async () => {
    const store = createMemoryPictures(10);
    const add = (id: string, size: number, board = "a") => store.add(board, id, { type: "image/png", bytes: Buffer.alloc(size) });
    expect([await add("1", 6), await add("2", 5), await add("1", 6), await add("2", 4), await add("3", 1), await add("3", 1, "b")]).toEqual([true, false, true, true, false, true]);
  });
});

describe.skipIf(ADMIN_URL === undefined)("req-001-pictures: the PostgreSQL store", () => {
  const database = `pictures_${randomUUID().replaceAll("-", "")}`;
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
  contract(async () => (await open()).pictures as PictureStore);

  it("AC-3: refuses a picture past the limit of a board", async () => {
    const pictures = (await open()).pictures as PictureStore;
    const client = new pg.Client({ connectionString: url.toString() });
    await client.connect();
    // The rows only have to weigh enough, so the database makes them.
    await client.query("INSERT INTO board_pictures (board, id, type, bytes) SELECT 'board:full', i::text, 'image/png', convert_to(repeat('x', $1), 'UTF8') FROM generate_series(1, 4) AS i", [MAX_BOARD_PICTURE_BYTES / 4]);
    await client.end();
    expect(await pictures.add("board:full", "new", { type: "image/png", bytes: PNG })).toBe(false);
    expect(await pictures.add("board:full", "1", { type: "image/png", bytes: PNG })).toBe(true);
  });
});

describe("req-001-pictures: the routes", () => {
  let h: AgentHarness;
  afterEach(() => h.close());
  const call = async (token: string | undefined, { method = "POST", id = "", board = "alpha", body = method === "POST" ? PNG : undefined, origin = PAGE }: { method?: string; id?: string; board?: string; body?: Buffer | undefined; origin?: string } = {}) =>
    fetch(`${h.base}/api/v1/boards/${board}/pictures${id && `/${id}`}`, { method, headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: new Uint8Array(body) } : {}) });
  const refusal = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];

  it("AC-1: a member adds a picture, and gets it back", async () => {
    h = await startAgentHarness();
    const ada = await h.issuer.token("user-ada");
    await h.admit(ada);
    const added = await call(ada);
    expect([added.status, added.headers.get("access-control-allow-origin")]).toEqual([201, PAGE]);
    const { id } = (await added.json()) as { id: string };
    expect(id).toBe(pictureId(PNG));
    const got = await call(ada, { method: "GET", id });
    expect([got.status, Buffer.from(await got.arrayBuffer())]).toEqual([200, PNG]);
    const header = (name: string) => got.headers.get(name);
    expect([header("content-type"), header("x-content-type-options"), header("content-security-policy"), header("cache-control")]).toEqual(["image/png", "nosniff", "default-src 'none'; sandbox", "private, max-age=31536000, immutable"]);
    expect(await refusal(await call(ada, { method: "GET", id: "x".repeat(43) }))).toEqual([404, "not-found"]);
  });

  it("AC-1: refuses a stranger, a missing token, an agent, another origin, and another method", async () => {
    h = await startAgentHarness();
    const [ada, eve] = [await h.issuer.token("user-ada"), await h.issuer.token("user-eve")];
    await h.admit(ada);
    const { token } = await h.issue(ada, "write");
    const id = pictureId(PNG);
    await call(ada);
    for (const options of [{}, { method: "GET", id }]) {
      expect(await refusal(await call(eve, options))).toEqual([403, "not-a-member"]);
      expect(await refusal(await call(undefined, options))).toEqual([401, "unauthorised"]);
      expect(await refusal(await call(token, options))).toEqual([401, "unauthorised"]);
      expect(await refusal(await call(ada, { ...options, origin: "https://evil.example" }))).toEqual([403, "origin-not-allowed"]);
    }
    expect(await refusal(await call(eve, { board: "free" }))).toEqual([403, "not-a-member"]);
    expect(await refusal(await call(ada, { method: "GET" }))).toEqual([405, "method-not-allowed"]);
    expect(await refusal(await call(ada, { method: "DELETE", id }))).toEqual([405, "method-not-allowed"]);
    expect((await call(undefined, { method: "OPTIONS" })).status).toBe(204);
  });

  it("AC-2: refuses other files, and a picture that is too large", async () => {
    h = await startAgentHarness();
    const ada = await h.issuer.token("user-ada");
    await h.admit(ada);
    expect(await refusal(await call(ada, { body: Buffer.from("<svg onload='alert(1)'/>") }))).toEqual([415, "unsupported-media-type"]);
    const large = (size: number) => call(ada, { body: Buffer.concat([PNG, Buffer.alloc(size - PNG.length)]) });
    expect((await large(MAX_PICTURE_BYTES)).status).toBe(201);
    expect(await refusal(await large(MAX_PICTURE_BYTES + 1))).toEqual([413, "body-too-large"]);
  });

  it("AC-3: caps how many pictures one person adds in a minute", async () => {
    h = await startAgentHarness();
    const ada = await h.issuer.token("user-ada");
    await h.admit(ada);
    const answers = await Promise.all(Array.from({ length: 61 }, () => call(ada)));
    expect(answers.filter(({ status }) => status === 429)).toHaveLength(1);
    expect((await call(ada, { method: "GET", id: pictureId(PNG) })).status).toBe(200);
  });

  it("AC-3: answers 503 while the database is down", async () => {
    const flaky = createFlakyStore();
    h = await startAgentHarness({ store: flaky.store });
    const ada = await h.issuer.token("user-ada");
    await h.admit(ada);
    flaky.setFailing(true);
    expect(await refusal(await call(ada))).toEqual([503, "auth-unavailable"]);
  });

  it("AC-1: with auth off, anyone adds and reads", async () => {
    h = await startAgentHarness();
    const server = createSyncServer({ port: 0, auth: { disabled: true }, logger: pino({ level: "silent" }) });
    await server.listen();
    const base = `http://127.0.0.1:${server.port}/api/v1/boards/open/pictures`;
    const added = await fetch(base, { method: "POST", body: new Uint8Array(PNG) });
    expect(added.status).toBe(201);
    expect((await fetch(`${base}/${pictureId(PNG)}`)).status).toBe(200);
    await server.destroy();
  });
});
