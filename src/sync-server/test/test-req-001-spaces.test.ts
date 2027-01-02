import { randomUUID } from "node:crypto";
import { addItem, deleteItems, digestOf, readSession, setPrivate, setTitle, updateItems } from "board-model";
import pg from "pg";
import pino from "pino";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createMemoryMembership, hashInvite, INVITE_MS, MAX_OPEN_INVITES, newInviteCode, type GivenRole, type MembershipStore } from "../src/membership.ts";
import { createMemorySpaces, createMemoryStars, MAX_OWNED_SPACES, MAX_SPACE_BOARDS, type SpaceStore, type StarStore } from "../src/spaces.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";

const ADMIN_URL = process.env.TEST_DATABASE_URL;
const person = (name: string) => ({ userId: `${name}-${randomUUID()}`, name });
const freshBoard = () => `board:${randomUUID()}`;
type Person = ReturnType<typeof person>;
interface Stores {
  spaces: SpaceStore;
  members: MembershipStore;
  stars: StarStore;
}

/** The same criteria run against each store. */
function contract(open: () => Promise<Stores>): void {
  let spaces: SpaceStore;
  let members: MembershipStore;
  let stars: StarStore;
  beforeAll(async () => void ({ spaces, members, stars } = await open()));

  const make = async (owner: Person, name = "Team") => {
    const id = randomUUID();
    expect(await spaces.create(id, name, owner)).toBe(true);
    return id;
  };
  const invite = async (id: string, role: GivenRole = "member", expiresAt = new Date(Date.now() + INVITE_MS)) => {
    const hash = hashInvite(newInviteCode());
    expect(await spaces.invite(id, hash, role, expiresAt)).toBe(true);
    return hash;
  };
  const bring = async (id: string, who: Person, role: GivenRole = "member") => void expect(await spaces.join(id, await invite(id, role), who)).toBe(role);

  it("REQ-001 AC-1: a person makes, names, and deletes spaces of their own", async () => {
    const [ada, bo] = [person("Ada"), person("Bo")];
    const [team, art] = [await make(ada, "Team"), await make(ada, "art")];
    expect(await spaces.list(ada.userId)).toEqual([{ id: art, name: "art", role: "owner" }, { id: team, name: "Team", role: "owner" }]);
    expect([await spaces.get(team, bo.userId), await spaces.list(bo.userId)]).toEqual([null, []]);
    await spaces.rename(team, "Crew");
    expect(await spaces.get(team, ada.userId)).toEqual({ id: team, name: "Crew", role: "owner" });
    await spaces.remove(team);
    expect([await spaces.get(team, ada.userId), await spaces.people(team)]).toEqual([null, []]);
  });

  it("REQ-001 AC-1: an invite lets one person in with its role, until it ends or someone cancels it", async () => {
    const [ada, bo, cy] = [person("Ada"), person("Bo"), person("Cy")];
    const id = await make(ada);
    const hash = await invite(id, "viewer");
    expect([await spaces.join(id, hash, bo), await spaces.join(id, hash, cy), await spaces.join(id, hash, bo)]).toEqual(["viewer", "invite-invalid", "viewer"]);
    expect((await spaces.people(id)).map(({ name, role }) => [name, role])).toEqual([["Ada", "owner"], ["Bo", "viewer"]]);
    expect(await spaces.join(id, await invite(id, "member", new Date(Date.now() - 1)), cy)).toBe("invite-invalid");
    const open = await invite(id);
    await spaces.cancelInvites(id);
    expect(await spaces.join(id, open, cy)).toBe("invite-invalid");
    const full = await Promise.all(Array.from({ length: MAX_OPEN_INVITES + 2 }, () => spaces.invite(id, hashInvite(newInviteCode()), "member", new Date(Date.now() + INVITE_MS))));
    expect(full.filter(Boolean)).toHaveLength(MAX_OPEN_INVITES);
  });

  it("REQ-001 AC-2: the people of a space open its boards with the higher one of their roles", async () => {
    const [ada, bo, cy] = [person("Ada"), person("Bo"), person("Cy")];
    const [id, board] = [await make(ada), freshBoard()];
    await members.open(board, ada);
    await bring(id, bo, "viewer");
    await bring(id, cy, "commenter");
    expect([await members.role(board, bo.userId), await members.open(board, bo)]).toEqual([null, "not-a-member"]);
    expect(await spaces.addBoard(id, board)).toBe(true);
    expect([await members.role(board, ada.userId), await members.open(board, bo), await members.role(board, cy.userId)]).toEqual(["owner", "viewer", "commenter"]);
    expect(await members.boardsOf(bo.userId)).toEqual([{ board, role: "viewer", space: id }]);
    expect(await members.rolesOf(cy.userId, [board, "board:other"])).toEqual(new Map([[board, "commenter"]]));
    expect((await members.list(board)).map(({ name, role, space }) => [name, role, space])).toEqual([["Ada", "owner", undefined], ["Bo", "viewer", id], ["Cy", "commenter", id]]);
    expect([await spaces.boardsFor(bo.userId), await spaces.boardsFor("nobody")]).toEqual([new Map([[board, id]]), new Map()]);
    expect(await members.ownersOf([board, "board:none"])).toEqual(new Map([[board, "Ada"]]));

    // An invite to the board gives Bo more than the space does.
    const hash = hashInvite(newInviteCode());
    await members.createInvite(board, hash, new Date(Date.now() + INVITE_MS), "member");
    expect([await members.acceptInvite(board, hash, bo), await members.role(board, bo.userId)]).toEqual(["member", "member"]);
    expect(await members.boardsOf(bo.userId)).toEqual([{ board, role: "member" }]);
    expect([await members.remove(board, bo.userId), await members.role(board, bo.userId), await members.remove(board, bo.userId)]).toEqual([true, "viewer", false]);
  });

  it("REQ-001 AC-2: the owner of a space edits its boards, and owns none of them", async () => {
    const [ada, bo] = [person("Ada"), person("Bo")];
    const [id, board] = [await make(ada), freshBoard()];
    await bring(id, bo);
    await members.open(board, bo);
    await spaces.addBoard(id, board);
    expect([await members.role(board, ada.userId), await members.deleteBoard(board, ada.userId), await members.transfer(board, bo.userId, ada.userId)]).toEqual(["member", null, "not-found"]);
  });

  it("REQ-001 AC-3: who leaves the space, or a board that leaves it, loses the way in", async () => {
    const [ada, bo, cy] = [person("Ada"), person("Bo"), person("Cy")];
    const [id, other, board] = [await make(ada), await make(ada, "Other"), freshBoard()];
    await members.open(board, ada);
    await bring(id, bo);
    await bring(id, cy);
    await spaces.addBoard(id, board);
    expect([await spaces.leave(id, ada.userId), await spaces.leave(id, bo.userId), await spaces.leave(id, bo.userId)]).toEqual([false, true, false]);
    expect([await members.role(board, bo.userId), await members.role(board, cy.userId)]).toEqual([null, "member"]);
    expect([await spaces.setRole(id, cy.userId, "viewer"), await spaces.setRole(id, ada.userId, "viewer"), await spaces.setRole(id, bo.userId, "viewer")]).toEqual([true, false, false]);
    expect(await members.role(board, cy.userId)).toBe("viewer");
    await spaces.addBoard(other, board);
    expect([await members.role(board, cy.userId), await spaces.dropBoard(id, board), await spaces.dropBoard(other, board)]).toEqual([null, false, true]);
    await spaces.addBoard(id, board);
    await spaces.remove(id);
    expect([await members.role(board, cy.userId), await members.role(board, ada.userId)]).toEqual([null, "owner"]);
    expect(await spaces.addBoard(id, board)).toBe(false);
  });

  it("REQ-001 AC-1: an owner hands the space on", async () => {
    const [ada, bo] = [person("Ada"), person("Bo")];
    const id = await make(ada);
    await bring(id, bo);
    expect([await spaces.transfer(id, ada.userId, "nobody"), await spaces.transfer(id, bo.userId, ada.userId), await spaces.transfer(id, ada.userId, ada.userId)]).toEqual(["not-found", "not-found", "not-found"]);
    expect(await spaces.transfer(id, ada.userId, bo.userId)).toBe("done");
    expect((await spaces.people(id)).map(({ name, role }) => `${name} ${role}`).sort()).toEqual(["Ada member", "Bo owner"]);
  });

  it("holds 20 spaces for each owner, and 200 boards in a space", async () => {
    const ada = person("Ada");
    const made = await Promise.all(Array.from({ length: MAX_OWNED_SPACES + 2 }, () => spaces.create(randomUUID(), "One", ada)));
    expect(made.filter(Boolean)).toHaveLength(MAX_OWNED_SPACES);
    const { id } = (await spaces.list(ada.userId))[0]!;
    const names = Array.from({ length: MAX_SPACE_BOARDS }, freshBoard);
    for (const board of names) await spaces.addBoard(id, board);
    expect([await spaces.addBoard(id, freshBoard()), await spaces.addBoard(id, names[0]!)]).toEqual([false, true]);
  });

  it("REQ-002 AC-1: keeps the stars of each person", async () => {
    const [ada, bo, board] = [person("Ada").userId, person("Bo").userId, freshBoard()];
    await stars.set(ada, board, true);
    await stars.set(ada, board, true);
    await stars.set(ada, "board:b", true);
    await stars.set(ada, "board:b", false);
    expect([await stars.of(ada), await stars.of(bo)]).toEqual([new Set([board]), new Set()]);
  });

  it("REQ-003: who deleted a board brings it back with its people and its space", async () => {
    const [ada, bo, cy] = [person("Ada"), person("Bo"), person("Cy")];
    const [id, board, second] = [await make(ada), freshBoard(), freshBoard()];
    for (const name of [board, second]) await members.open(name, ada);
    await bring(id, bo, "viewer");
    await spaces.addBoard(id, board);
    const hash = hashInvite(newInviteCode());
    await members.createInvite(board, hash, new Date(Date.now() + INVITE_MS), "commenter");
    await members.acceptInvite(board, hash, cy);
    expect((await members.deleteBoard(board, ada.userId))?.sort()).toEqual([ada, bo, cy].map(({ userId }) => userId).sort());
    await members.deleteBoard(second, ada.userId);
    expect([await members.role(board, bo.userId), await members.open(board, ada), await members.boardsOf(bo.userId)]).toEqual([null, "not-a-member", []]);
    expect((await members.deletedBy(ada.userId)).map((gone) => [gone.board, gone.deletedAt instanceof Date])).toEqual([[second, true], [board, true]]);
    expect([await members.deletedBy(bo.userId), await members.restore(board, bo.userId), await members.restore(freshBoard(), ada.userId)]).toEqual([[], false, false]);
    expect([await members.restore(board, ada.userId), await members.restore(board, ada.userId)]).toEqual([true, false]);
    expect([await members.role(board, ada.userId), await members.role(board, bo.userId), await members.role(board, cy.userId)]).toEqual(["owner", "viewer", "commenter"]);
    expect((await members.deletedBy(ada.userId)).map((gone) => gone.board)).toEqual([second]);
  });
}

describe("0000163: the memory stores", () =>
  contract(() => {
    const spaces = createMemorySpaces();
    return Promise.resolve({ spaces, members: createMemoryMembership(spaces.access), stars: createMemoryStars() });
  }));

/** A board with one note of each text. */
function boardOf(...texts: string[]): Y.Doc {
  const doc = new Y.Doc();
  for (const [index, text] of texts.entries()) addItem(doc, { kind: "note", x: index * 300, y: 0, colour: "#ffd166", text });
  return doc;
}

describe.skipIf(ADMIN_URL === undefined)("0000163: PostgreSQL", () => {
  const database = `spaces_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(ADMIN_URL ?? "postgres://unused");
  url.pathname = `/${database}`;
  const query = async (sql: string, connectionString = ADMIN_URL) => {
    const client = new pg.Client({ connectionString });
    await client.connect();
    return client.query(sql).finally(() => client.end());
  };
  let store: BoardStore;
  beforeAll(async () => {
    await query(`CREATE DATABASE ${database}`);
    store = await openBoardStore(url.toString(), pino({ level: "silent" }));
  });
  afterAll(async () => {
    await store.close();
    await query(`DROP DATABASE IF EXISTS ${database}`);
  });
  contract(() => Promise.resolve({ spaces: store.spaces!, members: store.members, stars: store.stars! }));

  it("REQ-002 AC-3 and REQ-004: keeps a sketch and the words with each store, and searches them as they are", async () => {
    const [a, b] = [freshBoard(), freshBoard()];
    const [first, second] = [boardOf("Ship 100% of it", "later"), boardOf("nothing")];
    await store.store(a, Y.encodeStateAsUpdate(first), "Launch", digestOf(first));
    await store.store(b, Y.encodeStateAsUpdate(second), "Other", digestOf(second));
    // A store without a digest keeps the last one.
    await store.store(a, Y.encodeStateAsUpdate(first), "Launch");
    expect((await store.summaries?.([a]))?.get(a)?.sketch?.marks).toHaveLength(2);
    const find = async (...words: string[]) => (await store.search?.([a, b], words, 9))?.map(({ name }) => name);
    expect([await find("100%"), await find("launch", "ship"), await find("%"), await find("_"), await find("launch", "nothing"), await find("nothing")]).toEqual([[a], [a], [a], [], [], [b]]);
    expect(await store.search?.([b], ["ship"], 9)).toEqual([]);
  });

  it("gives a board from before the digest its first one, and never replaces a newer one", async () => {
    const name = freshBoard();
    await store.store(name, Y.encodeStateAsUpdate(boardOf("old")), "Old");
    expect(await store.undigested?.()).toBe(name);
    await store.setDigest?.(name, { sketch: { w: 1, h: 1, marks: [] }, words: "old", items: "a" });
    await store.setDigest?.(name, { sketch: { w: 2, h: 2, marks: [] }, words: "new", items: "a" });
    expect([await store.undigested?.(), (await store.search?.([name], ["old"], 1))?.[0]?.words]).toEqual([null, "old"]);
  });

  it("REQ-003 AC-1: a board that is gone for good leaves the bin, and its record names nobody", async () => {
    const [ada, board] = [person("Ada"), freshBoard()];
    await store.members.open(board, ada);
    await store.stars?.set(ada.userId, board, true);
    await store.members.deleteBoard(board, ada.userId);
    await store.purge?.(new Date(Date.now() + 1000));
    expect([await store.members.deletedBy(ada.userId), await store.members.restore(board, ada.userId), await store.stars?.of(ada.userId)]).toEqual([[], false, new Set()]);
    const { rows } = await query(`SELECT people, space FROM board_deletions WHERE board = '${board}'`, url.toString());
    expect(rows).toEqual([{ people: null, space: null }]);
  });

  it("REQ-001 AC-3: tells the other servers about a change", async () => {
    const onSpaces = vi.fn();
    const stop = await store.listen?.({ onRevoke: vi.fn(), onRemove: vi.fn(), onRoleChange: vi.fn(), onLinkChange: vi.fn(), onSpaces, checkAll: () => Promise.resolve() });
    const id = randomUUID();
    await store.spaces?.create(id, "Team", person("Ada"));
    await store.spaces?.remove(id);
    await vi.waitFor(() => expect(onSpaces).toHaveBeenCalled());
    await stop?.();
  });
});

describe("0000163: the routes", () => {
  let harness: AgentHarness;
  let ada: string;
  let bo: string;
  beforeEach(async () => {
    harness = await startAgentHarness({ members: undefined, storeDebounceMs: 5 });
    [ada, bo] = [await harness.issuer.token("user-ada"), await harness.issuer.token("user-bo")];
  });
  afterEach(() => harness.close());
  const call = async (token: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: Record<string, never> & { error?: string } }> => {
    const response = await fetch(`${harness.base}/api/v1/${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as never };
  };
  const status = async (...args: Parameters<typeof call>) => {
    const { status: code, body } = await call(...args);
    return body.error ? `${code} ${body.error}` : code;
  };
  const makeSpace = async () => (await call(ada, "POST", "spaces", { name: " Team " })).body.id as unknown as string;
  const bring = async (id: string, role: GivenRole) => {
    const { code } = (await call(ada, "POST", `spaces/${id}/invites`, { role })).body as unknown as { code: string };
    return call(bo, "POST", `spaces/${id}/members`, { invite: code });
  };

  it("REQ-001: a person makes a space, and another one joins it, sees its board, and leaves", async () => {
    const id = await makeSpace();
    const doc = await harness.join("plan", ada);
    doc.transact(() => setTitle(doc, "Plan"));
    expect(await status(bo, "GET", `spaces/${id}`)).toBe("404 not-found");
    expect(await bring(id, "viewer")).toEqual({ status: 200, body: { role: "viewer" } });
    expect(await status(bo, "POST", `spaces/${id}/boards/plan`)).toBe("403 not-owner");
    expect(await status(ada, "POST", `spaces/${id}/boards/plan`)).toBe(204);
    expect((await call(bo, "GET", `spaces/${id}/members`)).body).toMatchObject({ id, name: "Team", role: "viewer", members: [{ role: "owner" }, { userId: "user-bo", role: "viewer" }] });
    await harness.join("plan", bo);
    await vi.waitFor(async () => expect((await call(bo, "GET", "boards")).body).toMatchObject({ boards: [{ id: "plan", title: "Plan", role: "viewer", owner: expect.any(String) as string, space: id, viaSpace: true }] }));
    expect(((await call(ada, "GET", "boards")).body as unknown as { boards: object[] }).boards[0]).not.toHaveProperty("viaSpace");
    expect(await status(bo, "DELETE", `spaces/${id}/members/user-bo`)).toBe(204);
    await expect(harness.join("plan", bo)).rejects.toThrow("not-a-member");
  });

  it("REQ-001 AC-3: closes the open pages of people who lose the way in", async () => {
    const id = await makeSpace();
    await harness.join("plan", ada);
    await bring(id, "member");
    await call(ada, "POST", `spaces/${id}/boards/plan`);
    const shared = await harness.join("plan", bo);
    expect(harness.server.openBoards()).toBe(1);
    await call(ada, "DELETE", `spaces/${id}/boards/plan`);
    // The page tries again with its token, and the server refuses it.
    await vi.waitFor(async () => {
      const own = await harness.join("plan", ada);
      shared.getMap("meta").set("title", "From outside");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(own.getMap("meta").get("title")).toBeUndefined();
      await expect(harness.join("plan", bo)).rejects.toThrow("not-a-member");
    });
  });

  it("REQ-001: refuses what a role doesn't allow", async () => {
    const id = await makeSpace();
    await bring(id, "viewer");
    await harness.join("mine", bo);
    const refused: [string, string, string, unknown?][] = [
      [bo, "POST", `spaces/${id}`, { name: "x" }], [bo, "DELETE", `spaces/${id}`], [bo, "POST", `spaces/${id}/invites`, { role: "member" }], [bo, "DELETE", `spaces/${id}/invites`],
      [bo, "POST", `spaces/${id}/members/user-ada`, { role: "viewer" }], [bo, "DELETE", `spaces/${id}/members/user-ada`], [bo, "POST", `spaces/${id}/boards/mine`], [bo, "DELETE", `spaces/${id}/boards/other`],
      [ada, "DELETE", `spaces/${id}/members/user-ada`], [ada, "POST", `spaces/${id}/members/user-ada`, { role: "viewer" }], [ada, "POST", `spaces/${id}/members/none`, { role: "viewer" }], [ada, "POST", `spaces/${id}/members/none`, { role: "owner" }],
      [ada, "POST", `spaces/${id}/members/%zz`, { role: "viewer" }], [ada, "DELETE", `spaces/${id}/members/none`], [ada, "DELETE", `spaces/${id}/boards/none`], [ada, "POST", "spaces", { name: " " }], ["cy", "POST", `spaces/${id}/members`, { invite: "A".repeat(43) }],
      [ada, "GET", `spaces/${id}/invites`], ["bad", "GET", "spaces"],
    ];
    const answers = [];
    const cy = await harness.issuer.token("user-cy");
    for (const [who, ...args] of refused) answers.push(await status(who === "cy" ? cy : who, ...args));
    expect(answers).toEqual([
      "403 not-owner", "403 not-owner", "403 not-owner", "403 not-owner", "403 not-owner", "403 not-owner", "403 read-only", "403 not-owner",
      "409 owner-stays", "409 owner-stays", "404 not-found", "404 not-found", "404 not-found", "404 not-found", "404 not-found", "400 invalid-request", "403 invite-invalid",
      "405 method-not-allowed", "401 unauthorised",
    ]);
    expect([await status(ada, "POST", `spaces/${id}`, { name: "Crew" }), await status(ada, "DELETE", `spaces/${id}/invites`), await status(ada, "POST", `spaces/${id}/members/user-bo`, { role: "owner" })]).toEqual([204, 204, 204]);
    expect((await call(ada, "GET", `spaces/${id}`)).body).toEqual({ id, name: "Crew", role: "member" });
    expect([await status(bo, "DELETE", `spaces/${id}`), (await call(ada, "GET", "spaces")).body]).toEqual([204, { spaces: [] }]);
  });

  it("REQ-001 AC-4: everyone in a space reads its templates, and a viewer adds none", async () => {
    const id = await makeSpace();
    await bring(id, "viewer");
    const made = (await call(ada, "POST", `spaces/${id}/templates`, { name: "Retro", file: "{}" })).body as unknown as { id: string };
    expect((await call(bo, "GET", `spaces/${id}/templates`)).body).toMatchObject({ templates: [{ id: made.id, name: "Retro" }] });
    expect((await call(bo, "GET", `spaces/${id}/templates/${made.id}`)).body).toEqual({ file: "{}" });
    expect([await status(bo, "POST", `spaces/${id}/templates`, { name: "x", file: "{}" }), await status(bo, "DELETE", `spaces/${id}/templates/${made.id}`), await status(bo, "GET", `spaces/${randomUUID()}/templates`)]).toEqual(["403 read-only", "403 read-only", "404 not-found"]);
    expect((await call(ada, "GET", "templates")).body).toEqual({ templates: [] });
    expect(await status(ada, "DELETE", `spaces/${id}/templates/${made.id}`)).toBe(204);
  });

  it("REQ-002 to REQ-004: a board shows its star, its sketch, and its words, and comes back from the bin", async () => {
    const doc = await harness.join("plan", ada);
    addItem(doc, { kind: "note", x: 0, y: 0, colour: "#ffd166", text: "Order the cake" });
    const secret = addItem(doc, { kind: "note", x: 300, y: 0, colour: "#ffd166", text: "surprise" });
    setPrivate(doc, true);
    const { round } = readSession(doc);
    updateItems(doc, new Map([[secret, { by: `${round}_x` }]]));
    expect([await status(bo, "POST", "boards/plan/star"), await status(ada, "POST", "boards/plan/star")]).toEqual(["403 not-a-member", 204]);
    await vi.waitFor(async () => expect(((await call(ada, "GET", "boards")).body as unknown as { boards: object[] }).boards[0]).toMatchObject({ id: "plan", starred: true, sketch: { marks: [["box", 0, 0, 400, 240, "#ffd166"]] } }));
    const find = async (token: string, words: string) => ((await call(token, "POST", "search", { words })).body as unknown as { boards: unknown[] }).boards;
    expect(await find(ada, "CAKE order")).toEqual([{ id: "plan", title: "", places: [{ item: expect.any(String) as string, words: "Order the cake" }] }]);
    expect([await find(ada, "surprise"), await find(bo, "cake"), await status(ada, "POST", "search", { words: " " })]).toEqual([[], [], "400 invalid-request"]);
    deleteItems(doc, [secret]);

    expect([await status(ada, "DELETE", "boards/plan/star"), await status(ada, "DELETE", "boards/plan")]).toEqual([204, 204]);
    const { boards } = (await call(ada, "GET", "bin")).body as unknown as { boards: { id: string; deletedAt: string; endsAt: string }[] };
    expect([boards[0]?.id, Date.parse(boards[0]!.endsAt) - Date.parse(boards[0]!.deletedAt)]).toEqual(["plan", 30 * 86_400_000]);
    expect([await status(bo, "POST", "bin/plan"), await status(ada, "POST", "bin/plan"), await status(ada, "POST", "bin/plan")]).toEqual(["404 not-found", 204, "404 not-found"]);
    await harness.join("plan", ada);
  });
});
