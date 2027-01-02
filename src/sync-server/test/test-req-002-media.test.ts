import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import pino from "pino";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { MAX_BOARD_MEDIA_BYTES, MAX_MEDIA_BYTES, MEDIA_PART_BYTES, createMemoryMedia, mediaType, partSize, partsOf, type MediaStore } from "../src/media.ts";
import { createSyncServer } from "../src/server.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { createFlakyStore } from "./flaky-store.ts";

const PAGE = "http://localhost:5173";
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const newId = () => randomBytes(32).toString("base64url");
const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.from("the rest of a song")]);

describe("req-002-media: the type and the parts of a file", () => {
  it("AC-4: reads the type from the bytes", () => {
    const type = (start: string) => mediaType(Buffer.from(start, "latin1"));
    expect(["\0\0\0\x20ftypisom", "\0\0\0\x20ftypM4A ", "\x1aE\xdf\xa3", "OggS", "RIFF1234WAVE", "fLaC", "ID3", "\xff\xfb", "\xff\xf3"].map(type)).toEqual(["video/mp4", "audio/mp4", "video/webm", "audio/ogg", "audio/wav", "audio/flac", "audio/mpeg", "audio/mpeg", "audio/mpeg"]);
    expect(["<svg>", "RIFF1234WEBP", "xxxx1234WAVE", "\xff\xd8\xff", "\xff", "", "xftyp", "\xff\xf1"].map(type)).toEqual(Array(8).fill(undefined));
  });

  it("AC-4: cuts a file into parts of 2 MiB", () => {
    expect([1, MEDIA_PART_BYTES, MEDIA_PART_BYTES + 1, MAX_MEDIA_BYTES].map(partsOf)).toEqual([1, 1, 2, 25]);
    expect([partSize(5, 0), partSize(5, 1), partSize(MEDIA_PART_BYTES + 3, 0), partSize(MEDIA_PART_BYTES + 3, 1)]).toEqual([5, 0, MEDIA_PART_BYTES, 3]);
  });
});

/** The same criteria run against each store. */
function contract(open: () => Promise<MediaStore>): void {
  let store: MediaStore;
  beforeAll(async () => {
    store = await open();
  });
  const board = () => `board:${randomUUID()}`;

  it("AC-1: a file counts once every part is there, whatever their order", async () => {
    const [at, id, head, tail] = [board(), newId(), Buffer.alloc(MEDIA_PART_BYTES, 1), Buffer.from("end")];
    expect(await store.begin(at, id, head.length + tail.length, "ada")).toBe("begun");
    expect(await store.addPart(at, id, 1, "ada", tail, undefined)).toBe("more");
    expect([await store.facts(at, id), await store.part(at, id, 1)]).toEqual([null, null]);
    expect(await store.addPart(at, id, 0, "ada", head, "video/mp4")).toBe("done");
    expect(await store.facts(at, id)).toEqual({ size: head.length + tail.length, type: "video/mp4" });
    expect(await store.part(at, id, 1)).toEqual(tail);
    expect((await store.part(at, id, 0))?.equals(head)).toBe(true);
    expect([await store.part(at, id, 2), await store.facts(board(), id), await store.cancel(at, id, "ada")]).toEqual([null, null, false]);
  });

  it("AC-4: refuses a part that doesn't fit, a second one, and one of another person", async () => {
    const [at, id] = [board(), newId()];
    await store.begin(at, id, 4, "ada");
    const add = (bytes: Buffer, part = 0, who = "ada") => store.addPart(at, id, part, who, bytes, "audio/mpeg");
    expect([await add(Buffer.from("abc")), await add(Buffer.from("abcde")), await add(Buffer.alloc(0), 1), await add(Buffer.from("abcd"), 0, "eve"), await store.addPart(at, newId(), 0, "ada", MP3, undefined)]).toEqual(["wrong", "wrong", "wrong", "not-found", "not-found"]);
    expect([await add(Buffer.from("abcd")), await add(Buffer.from("abcd"))]).toEqual(["done", "wrong"]);
  });

  it("AC-4: an id counts once on a board, and its author can take back a file that isn't whole", async () => {
    const [at, id] = [board(), newId()];
    expect([await store.begin(at, id, 4, "ada"), await store.begin(at, id, 4, "ada"), await store.begin(board(), id, 4, "ada")]).toEqual(["begun", "taken", "begun"]);
    expect([await store.cancel(at, id, "eve"), await store.cancel(at, id, "ada"), await store.cancel(at, id, "ada"), await store.begin(at, id, 4, "ada")]).toEqual([false, true, false, "begun"]);
  });

  it("AC-4: a board has an end, and a sweep drops what nobody finished", async () => {
    const [at, whole, open] = [board(), newId(), newId()];
    await store.sweep(new Date(Date.now() + 60_000));
    await store.begin(at, whole, MP3.length, "ada");
    await store.addPart(at, whole, 0, "ada", MP3, "audio/mpeg");
    expect(await store.begin(at, open, MAX_BOARD_MEDIA_BYTES - MP3.length + 1, "ada")).toBe("full");
    expect(await store.begin(at, open, MAX_BOARD_MEDIA_BYTES - MP3.length, "ada")).toBe("begun");
    expect(await store.begin(at, newId(), 1, "ada")).toBe("full");
    expect([await store.sweep(new Date(Date.now() - 60_000)), await store.sweep(new Date(Date.now() + 60_000))]).toEqual([0, 1]);
    expect([await store.begin(at, open, 1, "ada"), (await store.facts(at, whole))?.type]).toEqual(["begun", "audio/mpeg"]);
  });
}

describe("req-002-media: the memory store", () => contract(() => Promise.resolve(createMemoryMedia())));

describe.skipIf(ADMIN_URL === undefined)("req-002-media: the PostgreSQL store", () => {
  const database = `media_${randomUUID().replaceAll("-", "")}`;
  const admin = async (sql: string) => {
    const client = new pg.Client({ connectionString: ADMIN_URL });
    await client.connect();
    await client.query(sql).finally(() => client.end());
  };
  let store: BoardStore | undefined;
  const open = async () => {
    if (store) return store;
    await admin(`CREATE DATABASE ${database}`);
    const url = new URL(ADMIN_URL as string);
    url.pathname = `/${database}`;
    store = await openBoardStore(url.toString(), pino({ level: "silent" }));
    return store;
  };
  afterAll(async () => {
    await store?.close();
    await admin(`DROP DATABASE IF EXISTS ${database}`);
  });
  contract(async () => (await open()).media as MediaStore);

  it("AC-4: a board that a person deleted takes its files along", async () => {
    const { media, members, purge } = (await open()) as Required<BoardStore>;
    const [board, id] = [`board:${randomUUID()}`, newId()];
    await members.open(board, { userId: "ada", name: "Ada" });
    await media.begin(board, id, MP3.length, "ada");
    await media.addPart(board, id, 0, "ada", MP3, "audio/mpeg");
    await members.deleteBoard(board, "ada");
    await purge(new Date(Date.now() + 60_000));
    expect(await media.facts(board, id)).toBeNull();
  });
});

describe("req-002-media: the routes", () => {
  let h: AgentHarness;
  afterEach(() => h.close());
  const call = (token: string | undefined, method: string, path = "", body?: Buffer | object, { board = "alpha", origin = PAGE } = {}) =>
    fetch(`${h.base}/api/v1/boards/${board}/media${path}`, {
      method,
      headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !Buffer.isBuffer(body) ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body) } : {}),
    });
  const refusal = async (response: Promise<Response>) => {
    const { status, ...rest } = await response.then(async (r) => ({ status: r.status, ...((await r.json()) as { error: string }) }));
    return [status, rest.error];
  };
  const start = async (options = {}) => {
    h = await startAgentHarness(options);
    const ada = await h.issuer.token("user-ada");
    await h.admit(ada);
    return ada;
  };

  it("AC-1: a member adds a file in parts, and gets it back", async () => {
    const ada = await start();
    const [id, file] = [newId(), Buffer.concat([MP3, Buffer.alloc(MEDIA_PART_BYTES)])];
    const begun = await call(ada, "POST", "", { id, size: file.length });
    expect([begun.status, await begun.json()]).toEqual([201, { parts: 2, partBytes: MEDIA_PART_BYTES }]);
    expect(await refusal(call(ada, "GET", `/${id}`))).toEqual([404, "not-found"]);
    expect(await (await call(ada, "POST", `/${id}/0`, file.subarray(0, MEDIA_PART_BYTES))).json()).toEqual({ done: false });
    expect(await refusal(call(ada, "GET", `/${id}/0`))).toEqual([404, "not-found"]);
    expect(await (await call(ada, "POST", `/${id}/1`, file.subarray(MEDIA_PART_BYTES))).json()).toEqual({ done: true });
    expect(await (await call(ada, "GET", `/${id}`)).json()).toEqual({ size: file.length, type: "audio/mpeg", parts: 2 });
    const part = await call(ada, "GET", `/${id}/1`);
    expect(Buffer.from(await part.arrayBuffer()).equals(file.subarray(MEDIA_PART_BYTES))).toBe(true);
    expect(["content-type", "x-content-type-options", "content-security-policy", "cache-control"].map((name) => part.headers.get(name))).toEqual(["application/octet-stream", "nosniff", "default-src 'none'; sandbox", "private, no-store"]);
  });

  it("AC-4: refuses strangers, people who only read, agents, other origins, and other methods", async () => {
    const ada = await start();
    const eve = await h.issuer.token("user-eve");
    const { token } = await h.issue(ada, "write");
    const id = newId();
    const begin = { id, size: MP3.length };
    for (const [method, path, body] of [["POST", "", begin], ["GET", `/${id}`, undefined], ["POST", `/${id}/0`, MP3], ["DELETE", `/${id}`, undefined]] as const) {
      expect(await refusal(call(eve, method, path, body))).toEqual([403, "not-a-member"]);
      expect(await refusal(call(undefined, method, path, body))).toEqual([401, "unauthorised"]);
      expect(await refusal(call(token, method, path, body))).toEqual([401, "unauthorised"]);
      expect(await refusal(call(ada, method, path, body, { origin: "https://evil.example" }))).toEqual([403, "origin-not-allowed"]);
    }
    expect(await refusal(call(ada, "GET"))).toEqual([405, "method-not-allowed"]);
    expect(await refusal(call(ada, "POST", `/${id}`))).toEqual([405, "method-not-allowed"]);
    expect(await refusal(call(ada, "DELETE", `/${id}/0`))).toEqual([405, "method-not-allowed"]);
    expect((await call(undefined, "OPTIONS", `/${id}`)).status).toBe(204);
    expect((await call(ada, "GET", "/short")).status).toBe(404);
  });

  it("AC-4: refuses a bad start, a large file, other files, and parts that don't fit", async () => {
    const ada = await start();
    const id = newId();
    for (const body of [{}, { id }, { id, size: 0 }, { id, size: 1.5 }, { id, size: "9" }, { id: "short", size: 9 }, { id: 3, size: 9 }]) expect(await refusal(call(ada, "POST", "", body))).toEqual([400, "invalid-request"]);
    expect(await refusal(call(ada, "POST", "", { id, size: MAX_MEDIA_BYTES + 1 }))).toEqual([413, "body-too-large"]);
    expect((await call(ada, "POST", "", { id, size: MP3.length })).status).toBe(201);
    expect(await refusal(call(ada, "POST", "", { id, size: MP3.length }))).toEqual([409, "already-there"]);
    expect(await refusal(call(ada, "POST", `/${id}/0`, Buffer.from("<svg onload='x'/>")))).toEqual([415, "unsupported-media-type"]);
    expect(await refusal(call(ada, "POST", `/${id}/0`, MP3.subarray(1)))).toEqual([415, "unsupported-media-type"]);
    expect(await refusal(call(ada, "POST", `/${id}/0`, MP3.subarray(0, 9)))).toEqual([409, "wrong-part"]);
    expect(await refusal(call(ada, "POST", `/${id}/1`, MP3))).toEqual([409, "wrong-part"]);
    expect(await refusal(call(ada, "POST", `/${id}/0`, Buffer.alloc(MEDIA_PART_BYTES + 1)))).toEqual([413, "body-too-large"]);
    expect((await call(ada, "DELETE", `/${id}`)).status).toBe(204);
    expect(await refusal(call(ada, "DELETE", `/${id}`))).toEqual([404, "not-found"]);
    expect(await refusal(call(ada, "POST", `/${id}/0`, MP3))).toEqual([404, "not-found"]);
    for (let i = 0; i < 10; i++) await call(ada, "POST", "", { id: newId(), size: MAX_MEDIA_BYTES });
    expect(await refusal(call(ada, "POST", "", { id: newId(), size: 1 }))).toEqual([409, "too-many-files"]);
  });

  it("AC-4: caps the changes of one person in a minute, and answers 503 while the database is down", async () => {
    const ada = await start();
    const answers = await Promise.all(Array.from({ length: 121 }, () => call(ada, "DELETE", `/${newId()}`)));
    expect(answers.filter(({ status }) => status === 429)).toHaveLength(1);
    expect((await call(ada, "GET", `/${newId()}`)).status).toBe(404);
    await h.close();
    const flaky = createFlakyStore();
    const bo = await start({ store: { ...flaky.store, media: { ...createMemoryMedia(), facts: () => Promise.reject(new Error("down")) } } });
    expect(await refusal(call(bo, "GET", `/${newId()}`))).toEqual([503, "auth-unavailable"]);
  });

  it("AC-4: with sign-in off, everyone may add a file", async () => {
    await start();
    const server = createSyncServer({ port: 0, auth: { disabled: true }, logger: pino({ level: "silent" }) });
    await server.listen();
    const answer = await fetch(`http://127.0.0.1:${server.port}/api/v1/boards/free/media`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: newId(), size: 9 }) });
    await server.destroy();
    expect(answer.status).toBe(201);
  });
});
