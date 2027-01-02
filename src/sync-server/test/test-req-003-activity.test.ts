import { randomUUID } from "node:crypto";
import { addItem, deleteItems, updateItems } from "board-model";
import pg from "pg";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createActivityWatch, createMemoryActivity, MAX_ACTIVITY, type ActivityStore, type Stretch } from "../src/activity.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";

const ADMIN_URL = process.env.TEST_DATABASE_URL;
const MINUTE = 60_000;
const ADA = { userId: "ada", name: "Ada" };
const note = (id: string) => ({ id, kind: "note", x: 0, y: 0 }) as const;

describe("0000164 REQ-003: who did what", () => {
  const setup = () => {
    const [watch, doc] = [createActivityWatch(), new Y.Doc()];
    addItem(doc, note("old"));
    watch.follow(doc);
    const act = (now: number, work: () => void, sender: typeof ADA | undefined = ADA) => {
      work();
      watch.changed(doc, sender, now);
    };
    const take = () => watch.take("board:a", doc);
    return { watch, doc, act, take };
  };

  it("AC-1: counts each object once for what became of it", () => {
    const { doc, act, take } = setup();
    act(0, () => addItem(doc, note("a")));
    act(1, () => updateItems(doc, new Map([["a", { x: 5 }], ["old", { x: 5 }]])));
    act(2, () => addItem(doc, note("b")));
    act(3, () => deleteItems(doc, ["b"]));
    act(4, () => undefined);
    const [stretch] = take();
    expect(stretch).toMatchObject({ board: "board:a", userId: "ada", name: "Ada", added: 1, changed: 1, deleted: 0, items: ["a", "old"], startedAt: new Date(0), endedAt: new Date(3) });
    expect(take()).toEqual([]);
    act(5, () => deleteItems(doc, ["old"]));
    expect(take()).toMatchObject([{ id: stretch?.id, added: 1, changed: 0, deleted: 1, items: ["a"] }]);
    act(6, () => addItem(doc, note("old")));
    expect(take()).toMatchObject([{ added: 1, changed: 1, deleted: 0 }]);
  });

  it("AC-1: a rest of 10 minutes or an hour of work starts a new row, and each person has their own", () => {
    const { doc, act, take } = setup();
    act(0, () => updateItems(doc, new Map([["old", { x: 1 }]])));
    act(0, () => updateItems(doc, new Map([["old", { x: 2 }]])), { userId: "bo", name: "Bo" });
    act(11 * MINUTE, () => updateItems(doc, new Map([["old", { x: 3 }]])));
    expect(take().map(({ name, endedAt }) => [name, endedAt.getTime()])).toEqual([["Ada", 0], ["Ada", 11 * MINUTE], ["Bo", 0]]);
    for (let i = 1; i < 8; i++) act((11 + i * 9) * MINUTE, () => updateItems(doc, new Map([["old", { x: 10 + i }]])));
    expect(take()).toHaveLength(2);
  });

  it("AC-1: the server itself does nothing, and an unknown board has no list", () => {
    const { watch, doc, take } = setup();
    addItem(doc, note("x"));
    watch.changed(doc, undefined);
    watch.changed(doc, ADA);
    watch.changed(new Y.Doc(), ADA);
    expect([take(), watch.take("board:b", new Y.Doc())]).toEqual([[], []]);
  });

  it("AC-2: a row names its last 100 objects", () => {
    const { doc, act, take } = setup();
    act(0, () => doc.transact(() => Array.from({ length: 120 }, (_, i) => addItem(doc, note(`n${i}`)))));
    const [stretch] = take();
    expect([stretch?.added, stretch?.items.length, stretch?.items.at(-1)]).toEqual([120, 100, "n119"]);
  });
});

function contract(open: () => Promise<ActivityStore>): void {
  let store: ActivityStore;
  beforeAll(async () => void (store = await open()));
  const stretch = (board: string, ms: number, more: Partial<Stretch> = {}): Stretch => ({ id: randomUUID(), board, userId: "ada", name: "Ada", added: 1, changed: 2, deleted: 3, items: ["a"], startedAt: new Date(ms), endedAt: new Date(ms + 5), ...more });

  it("AC-1 and AC-3: keeps each row once, lists the newest first, and lets old ones go", async () => {
    const board = `board:${randomUUID()}`;
    const [first, second] = [stretch(board, 1000), stretch(board, 2000)];
    await store.keep([first, second, stretch(board, 3000, { added: 0, changed: 0, deleted: 0 }), stretch("board:other", 1)]);
    const next = { ...first, added: 9, items: ["a", "b"], endedAt: new Date(5000) };
    await store.keep([next]);
    expect(await store.list(board)).toEqual([next, second]);
    await store.expire(new Date(4000));
    expect(await store.list(board)).toEqual([next]);
    await store.keep(Array.from({ length: MAX_ACTIVITY }, (_, i) => stretch(board, 10_000 + i)));
    expect(await store.list(board)).toHaveLength(MAX_ACTIVITY);
  });
}

describe("0000164 REQ-003: the memory store", () => contract(() => Promise.resolve(createMemoryActivity())));

describe.skipIf(ADMIN_URL === undefined)("0000164 REQ-003: the PostgreSQL store", () => {
  const database = `activity_${randomUUID().replaceAll("-", "")}`;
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
    return store.activity as ActivityStore;
  });

  it("REQ-002 AC-3: followers and rows go with the board", async () => {
    const { followers, activity, members, purge } = store as Required<BoardStore>;
    const board = `board:${randomUUID()}`;
    await members.open(board, ADA);
    await followers.set(board, "ada", true);
    await followers.set(board, "ada", true);
    await followers.set(board, "bo", true);
    await followers.set(board, "bo", false);
    expect([await followers.of(board), await followers.has(board, "ada"), await followers.has(board, "bo")]).toEqual([["ada"], true, false]);
    await activity.keep([{ id: randomUUID(), board, userId: "ada", name: "Ada", added: 1, changed: 0, deleted: 0, items: [], startedAt: new Date(), endedAt: new Date() }]);
    await members.deleteBoard(board, "ada");
    await purge(new Date(Date.now() + 1000));
    expect([await followers.of(board), await activity.list(board)]).toEqual([[], []]);
  });
});
