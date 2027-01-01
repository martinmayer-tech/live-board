import { randomUUID } from "node:crypto";
import pg from "pg";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newTokenRecord, tokenRequest, type AgentTokenRecord } from "../src/agent-tokens.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { createMemoryTokenStore, MAX_LISTED_TOKENS, type AgentTokenStore } from "../src/token-store.ts";

// TEST_DATABASE_URL names an admin connection. CI sets it. Each run gets its own database.
const ADMIN_URL = process.env.TEST_DATABASE_URL;
const silent = pino({ level: "silent" });
const DAY_MS = 86_400_000;

function record(ownerId: string, createdAt: Date, days = 30): AgentTokenRecord {
  return newTokenRecord(ownerId, tokenRequest.parse({ name: "agent", boards: ["alpha"], access: "read", expiresInDays: days }), createdAt);
}

/** The same criteria run against each store. */
function contract(open: () => Promise<AgentTokenStore>): void {
  let store: AgentTokenStore;
  beforeAll(async () => {
    store = await open();
  });

  it("AC-1: lists an owner's records, newest first, with no token", async () => {
    const owner = `ada-${randomUUID()}`;
    const first = record(owner, new Date(Date.now() - 2000));
    const second = record(owner, new Date(Date.now() - 1000));
    await store.create(first);
    await store.create(second);
    await store.create(record(`grace-${randomUUID()}`, new Date()));

    const listed = await store.list(owner);
    expect(listed.map((item) => item.id)).toEqual([second.id, first.id]);
    expect(listed[0]).toEqual(second);
    expect(JSON.stringify(listed)).not.toMatch(/eyJ/);
    expect(await store.get(first.id)).toEqual(first);
    expect(await store.get(randomUUID())).toBeNull();
  });

  it("AC-2: only the owner revokes, and only once", async () => {
    const owner = `ada-${randomUUID()}`;
    const token = record(owner, new Date());
    await store.create(token);

    expect(await store.revoke(`grace-${randomUUID()}`, token.id)).toBe(false);
    expect(await store.revoke(owner, token.id)).toBe(true);
    expect(await store.revoke(owner, token.id)).toBe(false);
    expect((await store.get(token.id))?.revokedAt).toBeInstanceOf(Date);
  });

  it("AC-3: counts only live tokens", async () => {
    const owner = `ada-${randomUUID()}`;
    const revoked = record(owner, new Date());
    await store.create(record(owner, new Date()));
    await store.create(revoked);
    await store.create(record(owner, new Date(Date.now() - 2 * DAY_MS), 1));
    await store.revoke(owner, revoked.id);

    expect(await store.countLive(owner)).toBe(1);
  });

  it("0000157 REQ-001 AC-1: forgets a token that expired long ago, and no other", async () => {
    const owner = `ada-${randomUUID()}`;
    const limit = new Date(Date.now() - 30 * DAY_MS);
    const long = new Date(limit.getTime() - 91 * DAY_MS);
    const old = record(owner, long, 90);
    const revokedLongAgo = record(owner, long, 1);
    const border = record(owner, new Date(limit.getTime() - DAY_MS), 1);
    const live = record(owner, new Date(), 90);
    const revoked = record(owner, new Date(), 90);
    for (const item of [old, revokedLongAgo, border, live, revoked]) await store.create(item);
    await store.revoke(owner, revokedLongAgo.id, long);
    await store.revoke(owner, revoked.id);

    expect(await store.forgetExpired(limit)).toBe(2);
    expect(await store.forgetExpired(limit)).toBe(0);
    expect((await store.list(owner)).map((item) => item.id).sort()).toEqual([border.id, live.id, revoked.id].sort());
    expect(await store.get(old.id)).toBeNull();
  });

  it("0000157 REQ-001 AC-2: lists live tokens first, and stops at the limit", async () => {
    const owner = `ada-${randomUUID()}`;
    const live = record(owner, new Date(Date.now() - 5 * DAY_MS));
    await store.create(live);
    const dead = Array.from({ length: MAX_LISTED_TOKENS }, (_, i) => record(owner, new Date(Date.now() - 2 * DAY_MS - i * 1000), 1));
    await Promise.all(dead.map((item) => store.create(item)));

    const listed = await store.list(owner);
    expect(listed).toHaveLength(MAX_LISTED_TOKENS);
    expect(listed.slice(0, 2).map((item) => item.id)).toEqual([live.id, dead[0]?.id]);
    expect(listed.some((item) => item.id === dead.at(-1)?.id)).toBe(false);
  });
}

describe("req-002-token-store: the memory store", () => {
  contract(() => Promise.resolve(createMemoryTokenStore()));
});

describe.skipIf(ADMIN_URL === undefined)("req-002-token-store: the PostgreSQL store", () => {
  let admin: pg.Client;
  let boards: BoardStore | undefined;
  const name = `token_test_${randomUUID().replaceAll("-", "")}`;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: ADMIN_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
  });

  afterAll(async () => {
    await boards?.close();
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end();
  });

  contract(async () => {
    const url = new URL(ADMIN_URL ?? "");
    url.pathname = `/${name}`;
    boards = await openBoardStore(url.toString(), silent);
    return boards.agentTokens;
  });
});
