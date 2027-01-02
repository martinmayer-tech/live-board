import { randomUUID } from "node:crypto";
import { createNote, listNotes, listThreads, reply, startThread } from "board-model";
import pg from "pg";
import pino from "pino";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createMemoryLinks, GUEST_MS, guestName, hashPassword, isPassword, linkCode, linkIdOf, signGuest, verifyGuest, type BoardLink, type LinkStore } from "../src/links.ts";
import type { RevocationHandlers } from "../src/revocations.ts";
import { createMemoryMembership } from "../src/membership.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { visitBoard, type BoardVisit } from "./board-visit.ts";
import { createFlakyStore } from "./flaky-store.ts";

const ADMIN_URL = process.env.TEST_DATABASE_URL;
const DAY = 86_400_000;

/** The same criteria run against each store. */
function contract(open: () => Promise<LinkStore>): void {
  let store: LinkStore;
  beforeAll(async () => {
    store = await open();
  });

  it("0000159 REQ-001 AC-1: holds one link per board, and a change keeps its id", async () => {
    const board = `board:${randomUUID()}`;
    expect([await store.get(board), await store.byId(randomUUID()), await store.close(board)]).toEqual([null, null, false]);
    const first = await store.save(board, { role: "viewer", expiresAt: null });
    expect(first).toEqual({ id: expect.any(String) as string, board, role: "viewer", password: null, epoch: 1, expiresAt: null });
    const end = new Date(Date.now() + DAY);
    const second = await store.save(board, { role: "commenter", expiresAt: end });
    expect(second).toEqual({ ...first, role: "commenter", expiresAt: end });
    expect([await store.get(board), await store.byId(first.id)]).toEqual([second, second]);
    expect([await store.close(board), await store.get(board)]).toEqual([true, null]);
    expect((await store.save(board, { role: "viewer", expiresAt: null })).id).not.toBe(first.id);
  });

  it("0000159 REQ-001 AC-4: each change of the password starts another epoch, and nothing else does", async () => {
    const board = `board:${randomUUID()}`;
    const save = async (password?: string | null) => {
      const link = await store.save(board, { role: "viewer", expiresAt: null, ...(password === undefined ? {} : { password }) });
      return [link.epoch, link.password];
    };
    expect([await save("a"), await save(), await save("b"), await save(null), await save()]).toEqual([[1, "a"], [1, "a"], [2, "b"], [3, null], [3, null]]);
  });
}

describe("0000159 REQ-001: links in memory", () => contract(() => Promise.resolve(createMemoryLinks())));

describe.skipIf(ADMIN_URL === undefined)("0000159 REQ-001: links in PostgreSQL", () => {
  const database = `links_${randomUUID().replaceAll("-", "")}`;
  const query = async (sql: string) => {
    const client = new pg.Client({ connectionString: ADMIN_URL });
    await client.connect();
    return client.query(sql).finally(() => client.end());
  };
  let store: BoardStore;
  afterAll(async () => {
    await store.close();
    await query(`DROP DATABASE IF EXISTS ${database}`);
  });
  contract(async () => {
    await query(`CREATE DATABASE ${database}`);
    const url = new URL(ADMIN_URL ?? "postgres://unused");
    url.pathname = `/${database}`;
    store = await openBoardStore(url.toString(), pino({ level: "silent" }));
    return store.links as LinkStore;
  });

  it("0000159 REQ-001 AC-4: every server hears of a change, and the link goes with its board", async () => {
    const onLinkChange = vi.fn<(board: string) => void>();
    const stop = await store.listen?.({ onRevoke: vi.fn(), onRemove: vi.fn(), onRoleChange: vi.fn(), onLinkChange, onSpaces: vi.fn(), checkAll: () => Promise.resolve() });
    const [board, ada] = [`board:${randomUUID()}`, { userId: randomUUID(), name: "ada" }];
    await store.members.open(board, ada);
    await store.links?.save(board, { role: "viewer", expiresAt: null });
    await vi.waitFor(() => expect(onLinkChange.mock.calls).toEqual([[board]]));
    await store.members.deleteBoard(board, ada.userId);
    expect(await store.links?.get(board)).toBeNull();
    await vi.waitFor(() => expect(onLinkChange).toHaveBeenCalledTimes(2));
    await stop?.();
  });
});

describe("0000159 REQ-001: codes, passwords, and guest tokens", () => {
  const secret = "s".repeat(32);
  const link: BoardLink = { id: randomUUID(), board: "board:alpha", role: "viewer", password: null, epoch: 3, expiresAt: null };

  it("AC-1: a code names its link, and no other secret or letter makes one", () => {
    const code = linkCode(secret, link.id);
    expect([code.length, linkIdOf(secret, code), linkCode(secret, link.id)]).toEqual([43, link.id, code]);
    expect([linkIdOf("t".repeat(32), code), linkIdOf(secret, `${code[0] === "A" ? "B" : "A"}${code.slice(1)}`), linkIdOf(secret, "short")]).toEqual([null, null, null]);
  });

  it("AC-3: a password opens its own hash alone", async () => {
    const [one, two] = [await hashPassword("ocean"), await hashPassword("ocean")];
    expect(one).not.toBe(two);
    expect([await isPassword("ocean", one), await isPassword("Ocean", one), await isPassword("ocean", "broken")]).toEqual([true, false, false]);
  });

  it("AC-2: marks the name of a guest, and keeps it visible and short", () => {
    expect([guestName(" Ann\u202E "), guestName(""), guestName("\u200B"), guestName("x".repeat(99)).length]).toEqual(["Ann (guest)", "Guest", "Guest", 64]);
  });

  it("AC-2, AC-4: a token holds the guest and the link, and ends with it", async () => {
    const now = Date.now();
    const { token, user } = await signGuest(secret, link, "Ann", now);
    expect(await verifyGuest(secret, token)).toEqual(user);
    expect([user.name, user.link, user.expiresAt]).toEqual(["Ann (guest)", { id: link.id, epoch: 3 }, Math.floor((now + GUEST_MS) / 1000) * 1000]);
    expect((await signGuest(secret, { ...link, expiresAt: new Date(now + 5000) }, "Ann", now)).user.expiresAt).toBe(Math.floor((now + 5000) / 1000) * 1000);
    for (const bad of [() => verifyGuest("t".repeat(32), token), () => verifyGuest(undefined, token), () => verifyGuest(secret, "x.y.z")]) await expect(bad()).rejects.toThrow();
    const { token: old } = await signGuest(secret, { ...link, expiresAt: new Date(now - 60_000) }, "Ann", now);
    await expect(verifyGuest(secret, old)).rejects.toThrow();
  });
});

describe("0000159: guests on a board", () => {
  let h: AgentHarness;
  let ada: string;
  const visits: BoardVisit[] = [];
  afterEach(async () => {
    for (const visit of visits.splice(0)) visit.leave();
    await h.close();
  });
  const call = (method: string, path: string, token?: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${h.base}/api/v1/${path}`, {
      method,
      headers: { ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const answer = async (response: Promise<Response>) => {
    const got = await response;
    const text = await got.text();
    return `${got.status} ${text ? ((JSON.parse(text) as { error?: string }).error ?? "") : ""}`.trim();
  };
  const start = async (options: Parameters<typeof startAgentHarness>[0] = {}) => {
    h = await startAgentHarness(options);
    ada = await h.issuer.token("ada");
    await h.admit(ada);
  };
  interface Link {
    code: string;
    role: string;
    hasPassword: boolean;
    expiresAt: string | null;
  }
  const save = async (settings: object = {}): Promise<Link> => ((await (await call("POST", "boards/alpha/link", ada, { role: "viewer", expiresInDays: null, ...settings })).json()) as { link: Link }).link;
  const enter = async (code: string, more: object = {}) => (await (await call("POST", "guests", undefined, { code, name: "Ann", ...more })).json()) as { token: string; board: string; role: string; userId: string; name: string };
  const visit = async (token: string) => {
    const page = await visitBoard(h, "alpha", token);
    visits.push(page);
    return page;
  };

  it("REQ-001 AC-1: the owner opens, reads, changes, and closes the link, and nobody else does", async () => {
    await start();
    expect(await (await call("GET", "boards/alpha/link", ada)).json()).toEqual({ link: null });
    const link = await save({ expiresInDays: 7 });
    expect(link).toEqual({ code: expect.stringMatching(/^[\w-]{43}$/) as string, role: "viewer", hasPassword: false, expiresAt: expect.any(String) as string });
    expect(Math.round((new Date(link.expiresAt ?? 0).getTime() - Date.now()) / DAY)).toBe(7);
    expect(await save({ role: "member", password: "ocean" })).toEqual({ code: link.code, role: "member", hasPassword: true, expiresAt: null });
    expect(await (await call("GET", "boards/alpha/link", ada)).json()).toEqual({ link: { code: link.code, role: "member", hasPassword: true, expiresAt: null } });
    const guest = await enter(link.code, { password: "ocean" });
    const grace = await h.issuer.token("grace");
    expect([await answer(call("GET", "boards/alpha/link", guest.token)), await answer(call("DELETE", "boards/alpha/link", grace)), await answer(call("DELETE", "boards/alpha/link"))]).toEqual(["403 not-owner", "403 not-a-member", "401 unauthorised"]);
    const wishes = [{ role: "owner" }, { expiresInDays: 0 }, { expiresInDays: 366 }, { password: "abc" }, { more: 1 }];
    expect(await Promise.all(wishes.map((wish) => answer(call("POST", "boards/alpha/link", ada, { role: "viewer", expiresInDays: 1, ...wish }))))).toEqual(wishes.map(() => "400 invalid-request"));
    expect([await answer(call("DELETE", "boards/alpha/link", ada)), await answer(call("PATCH", "boards/alpha/link", ada)), await answer(call("GET", "guests"))]).toEqual(["204", "405 method-not-allowed", "405 method-not-allowed"]);
    expect((await save()).code).not.toBe(link.code);
  });

  it("REQ-001 AC-2: a guest enters with a name, edits with an edit link, and others read the name", async () => {
    await start();
    const { code } = await save({ role: "member" });
    const guest = await enter(code);
    expect(guest).toMatchObject({ board: "alpha", role: "member", name: "Ann (guest)", userId: expect.stringMatching(/^guest:/) as string });
    expect(await (await call("GET", "boards/alpha/access", guest.token)).json()).toEqual({ role: "member" });
    const [owner, page] = [await visit(ada), await visit(guest.token)];
    createNote(page.doc, { x: 0, y: 0, text: "hello" });
    await vi.waitFor(() => expect(listNotes(owner.doc).map(({ text }) => text)).toEqual(["hello"]));
    // A guest is nobody's member, so the list of people stays short.
    expect(await h.members.list("board:alpha")).toHaveLength(1);
  });

  it("REQ-001 AC-3: a password keeps visitors out, and the server caps the tries", async () => {
    await start();
    const { code } = await save({ password: "ocean" });
    const attempt = (more: object) => answer(call("POST", "guests", undefined, { code, ...more }));
    expect([await attempt({}), await attempt({ password: "river" }), await attempt({ password: "ocean" })]).toEqual(["403 password-needed", "403 password-wrong", "201"]);
    const many = await Promise.all(Array.from({ length: 60 }, () => attempt({ password: "river" })));
    expect(many.filter((one) => one === "429 too-many-requests")).toHaveLength(2);
    expect(await answer(call("POST", "guests", undefined, { code: "A".repeat(43) }))).toBe("403 link-closed");
  });

  it("REQ-001 AC-4: a new password, a new role, and a close each end the visits at once", async () => {
    await start();
    const { code } = await save({ role: "member" });
    const guest = await enter(code);
    const [owner, page] = [await visit(ada), await visit(guest.token)];
    await save({ role: "viewer" });
    await vi.waitFor(() => expect(page.closed()).toMatch(/:role-changed$/));
    const again = await visit(guest.token);
    createNote(again.doc, { x: 0, y: 0, text: "no" });
    await save({ role: "viewer", password: "ocean" });
    await vi.waitFor(() => expect(again.closed()).toMatch(/:role-changed$/));
    await expect(visit(guest.token)).rejects.toThrow("unauthorised");
    const inside = await visit((await enter(code, { password: "ocean" })).token);
    expect(listNotes(inside.doc)).toEqual([]);
    await call("DELETE", "boards/alpha/link", ada);
    await vi.waitFor(() => expect(inside.closed()).toMatch(/:role-changed$/));
    expect([await answer(call("POST", "guests", undefined, { code, password: "ocean" })), owner.closed()]).toEqual(["403 link-closed", ""]);
  });

  it("REQ-001 AC-4: a passed end closes the visit, and an old address stays closed", async () => {
    const store = createFlakyStore().store;
    const links = createMemoryLinks();
    await start({ store: { ...store, links } });
    const { code } = await save();
    await links.save("board:alpha", { role: "viewer", expiresAt: new Date(Date.now() + 1500) });
    const page = await visit((await enter(code)).token);
    await vi.waitFor(() => expect(page.closed()).toMatch(/:token-expired$/), 3000);
    await vi.waitFor(async () => expect(await answer(call("POST", "guests", undefined, { code }))).toBe("403 link-closed"), 2000);
    expect(await (await call("GET", "boards/alpha/link", ada)).json()).toEqual({ link: null });
    expect((await save()).code).not.toBe(code);
  });

  it("REQ-001 AC-4: a deleted board takes its link and its guests along", async () => {
    await start();
    const { code } = await save();
    const page = await visit((await enter(code)).token);
    expect(await answer(call("DELETE", "boards/alpha", ada))).toBe("204");
    await vi.waitFor(() => expect(page.closed()).toMatch(/:role-changed$/));
    expect(await answer(call("POST", "guests", undefined, { code }))).toBe("403 link-closed");
  });

  it("REQ-001 AC-4: a link that closes during the join ends the visit", async () => {
    const store = createFlakyStore().store;
    const links = createMemoryLinks();
    let reads = 0;
    await start({ store: { ...store, links: { ...links, get: (board) => (++reads > 1 ? Promise.resolve(null) : links.get(board)) } } });
    const { code } = await save();
    reads = 0;
    const page = await visit((await enter(code)).token);
    await vi.waitFor(() => expect(page.closed()).toMatch(/:role-changed$/));
  });

  it("REQ-001 AC-4: a check of everything ends the visits whose link changed unheard", async () => {
    const links = createMemoryLinks();
    let checkAll = () => Promise.resolve();
    const listen = (handlers: RevocationHandlers) => {
      checkAll = () => handlers.checkAll();
      return Promise.resolve(() => Promise.resolve());
    };
    await start({ store: { ...createFlakyStore().store, links, listen } });
    const { code } = await save();
    const page = await visit((await enter(code)).token);
    await checkAll();
    expect(page.closed()).toBe("");
    await links.save("board:alpha", { role: "member", expiresAt: null });
    await checkAll();
    await vi.waitFor(() => expect(page.closed()).toMatch(/:role-changed$/));
  });

  it("REQ-003 AC-1: a guest token opens its own board alone, and none of the routes of members", async () => {
    await start();
    const { token } = await enter((await save({ role: "member" })).code);
    await expect(visitBoard(h, "beta", token)).rejects.toThrow("unauthorised");
    const paths = ["boards", "notices", "templates", "boards/alpha/members", "boards/alpha/versions", "agent-tokens", "boards/alpha/notes"];
    expect(await Promise.all(paths.map((path) => answer(call("GET", path, token))))).toEqual(paths.map(() => "401 unauthorised"));
    expect([await answer(call("POST", "boards/alpha/space-ticket", token)), await answer(call("GET", "boards/beta/access", token))]).toEqual(["503 space-tickets-off", "403 not-a-member"]);
  });

  it("REQ-003 AC-1: a guest reads the pictures, and adds some with an edit link", async () => {
    await start();
    const png = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.from("rest")]);
    const add = (token: string) => fetch(`${h.base}/api/v1/boards/alpha/pictures`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: png });
    const { code } = await save({ role: "member" });
    const { token } = await enter(code);
    const { id } = (await (await add(token)).json()) as { id: string };
    await save({ role: "commenter" });
    expect([(await call("GET", `boards/alpha/pictures/${id}`, token)).status, await answer(add(token))]).toEqual([200, "403 read-only"]);
  });

  it("REQ-003: links stay off without a secret, without sign-in, and while the store fails", async () => {
    await start({ agentTokenSecret: undefined });
    expect([await answer(call("GET", "boards/alpha/link", ada)), await answer(call("POST", "guests", undefined, { code: "A".repeat(43) }))]).toEqual(["503 links-off", "503 links-off"]);
    await h.close();
    await start({ store: createFlakyStore().store });
    expect(await answer(call("GET", "boards/alpha/link", ada))).toBe("503 links-off");
    await h.close();
    const broken = { ...createMemoryLinks(), byId: () => Promise.reject(new Error("down")), get: () => Promise.reject(new Error("down")) };
    await start({ store: { ...createFlakyStore().store, links: broken } });
    expect([await answer(call("GET", "boards/alpha/link", ada)), await answer(call("POST", "boards/alpha/link", ada, { role: "viewer", expiresInDays: 1 }))]).toEqual(["503 auth-unavailable", "503 auth-unavailable"]);
  });

  it("REQ-001: another site can't call the routes, and a page gets its preflight", async () => {
    await start();
    expect(await answer(call("POST", "guests", undefined, { code: "A".repeat(43) }, { Origin: "https://evil.example" }))).toBe("403 origin-not-allowed");
    expect(await Promise.all(["guests", "boards/alpha/threads"].map(async (path) => (await call("OPTIONS", path, undefined, undefined, { Origin: "http://localhost:5173" })).status))).toEqual([204, 204]);
    expect(await answer(call("POST", "boards/alpha/threads", ada, {}, { Origin: "https://evil.example" }))).toBe("403 origin-not-allowed");
  });

  describe("REQ-002: a commenter", () => {
    const pin = { x: 1, y: 2, on: "" };
    const join = async (role: string) => {
      const grace = await h.issuer.token("grace");
      const { code } = (await (await call("POST", "boards/alpha/invites", ada, { role })).json()) as { code: string };
      await call("POST", "boards/alpha/members", grace, { invite: code });
      return grace;
    };

    it("AC-1, AC-2, AC-3: writes comments in their own name, and changes nothing else", async () => {
      await start();
      const grace = await join("commenter");
      const [owner, page] = [await visit(ada), await visit(grace)];
      createNote(page.doc, { x: 0, y: 0, text: "dropped" });
      startThread(page.doc, pin, { id: "ada", name: "ada" }, "forged", 1);
      const { id } = (await (await call("POST", "boards/alpha/threads", grace, { ...pin, text: "Why?", to: [{ id: "ada", name: "ada" }] })).json()) as { id: string };
      const seen = () => listThreads(owner.doc);
      await vi.waitFor(() => expect(seen()).toHaveLength(1));
      expect(seen()[0]).toMatchObject({ id, ...pin, messages: [{ author: { id: "grace", name: "grace" }, text: "Why?", to: [{ id: "ada", name: "ada" }] }] });
      reply(owner.doc, id, { id: "ada", name: "ada" }, "Because", 2);
      expect(await answer(call("POST", `boards/alpha/threads/${id}/messages`, grace, { text: "I see" }))).toBe("204");
      expect(await answer(call("POST", `boards/alpha/threads/${id}`, grace, { resolved: true }))).toBe("204");
      await vi.waitFor(() => expect([seen()[0]?.resolved, seen()[0]?.messages.map(({ text }) => text).sort()]).toEqual([true, ["Because", "I see", "Why?"]]));
      const [first, second] = [seen()[0]!.messages.find(({ text }) => text === "Why?")!, seen()[0]!.messages.find(({ text }) => text === "Because")!];
      expect(await answer(call("DELETE", `boards/alpha/threads/${id}/messages/${second.id}`, grace))).toBe("403 not-yours");
      expect(await answer(call("DELETE", `boards/alpha/threads/${id}/messages/${first.id}`, grace))).toBe("204");
      await vi.waitFor(() => expect(seen()[0]?.messages).toHaveLength(2));
      expect(listNotes(owner.doc)).toEqual([]);
      // The mention reached the owner, as one from a page does.
      expect(((await (await call("GET", "notices", ada)).json()) as { notices: unknown[] }).notices).toHaveLength(1);
    });

    it("AC-3, AC-4: a guest comments with a comment link, and a viewer, a stranger, or an agent doesn't", async () => {
      await start();
      const { code } = await save({ role: "commenter" });
      const guest = await enter(code);
      const post = (token?: string, body: object = { ...pin, text: "Hi" }) => answer(call("POST", "boards/alpha/threads", token, body));
      expect(await post(guest.token)).toBe("201");
      const owner = await visit(ada);
      expect(listThreads(owner.doc)[0]?.messages[0]?.author).toEqual({ id: guest.userId, name: "Ann (guest)" });
      await save({ role: "viewer" });
      const viewer = await join("viewer");
      const { token: agent } = await h.issue(ada, "write");
      expect([await post(guest.token), await post(viewer), await post(await h.issuer.token("eve")), await post(agent), await post()]).toEqual(["403 read-only", "403 read-only", "403 not-a-member", "401 unauthorised", "401 unauthorised"]);
      const bad = [{ ...pin, text: " " }, { ...pin, text: "x".repeat(2001) }, { x: 1, y: 2, text: "no on" }, { ...pin, on: "a b", text: "x" }, { ...pin, text: "x", author: "eve" }];
      expect(await Promise.all(bad.map((body) => post(ada, body)))).toEqual(bad.map(() => "400 invalid-request"));
      expect([await answer(call("POST", "boards/alpha/threads/none", ada, { resolved: true })), await answer(call("GET", "boards/alpha/threads", ada))]).toEqual(["404 not-found", "405 method-not-allowed"]);
      const [thread] = listThreads(owner.doc);
      expect(await answer(call("DELETE", `boards/alpha/threads/${thread?.id}/messages/none`, ada))).toBe("404 not-found");
    });

    it("AC-1: a change between view and comment reaches the open page, and the agents only read", async () => {
      await start();
      const grace = await join("commenter");
      const { token } = await h.issue(grace, "write");
      expect(await answer(call("POST", "boards/alpha/notes", token, { x: 0, y: 0 }))).toBe("403 read-only");
      const page = await visit(grace);
      expect(await (await call("GET", "boards/alpha/access", grace)).json()).toEqual({ role: "commenter" });
      await call("POST", "boards/alpha/members/grace", ada, { role: "viewer" });
      await vi.waitFor(() => expect(page.closed()).toMatch(/:role-changed$/));
      expect(await (await call("GET", "boards/alpha/access", grace)).json()).toEqual({ role: "viewer" });
    });

    it("AC-2: caps the comments of one person", async () => {
      await start();
      const many = await Promise.all(Array.from({ length: 61 }, () => answer(call("POST", "boards/alpha/threads/none", ada, { resolved: true }))));
      expect(many.filter((one) => one === "429 too-many-requests")).toHaveLength(1);
    });

    it("AC-2: a store that fails gives 503", async () => {
      await start({ members: { ...createMemoryMembership(), role: () => Promise.reject(new Error("down")) } });
      expect([await answer(call("POST", "boards/alpha/threads", ada, { ...pin, text: "x" })), await answer(call("GET", "boards/alpha/access", ada))]).toEqual(["503 auth-unavailable", "503 auth-unavailable"]);
    });
  });
});
