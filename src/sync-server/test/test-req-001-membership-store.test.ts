import { randomUUID } from "node:crypto";
import pg from "pg";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createMemoryMembership,
  hashInvite,
  INVITE_MS,
  MAX_MEMBERS,
  MAX_OPEN_INVITES,
  MAX_OWNED_BOARDS,
  memberName,
  newInviteCode,
  type MembershipStore,
} from "../src/membership.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";

// TEST_DATABASE_URL names an admin connection. CI sets it. Each run gets its own database.
const ADMIN_URL = process.env.TEST_DATABASE_URL;

const person = (name: string) => ({ userId: `${name}-${randomUUID()}`, name });
const freshBoard = () => `board:${randomUUID()}`;
const later = () => new Date(Date.now() + INVITE_MS);

/** The same criteria run against each store. */
function contract(open: () => Promise<MembershipStore>): void {
  let store: MembershipStore;
  beforeAll(async () => {
    store = await open();
  });

  async function invite(board: string, expiresAt = later()): Promise<Buffer> {
    const hash = hashInvite(newInviteCode());
    expect(await store.createInvite(board, hash, expiresAt)).toBe(true);
    return hash;
  }

  it("REQ-001 AC-1: of many people who open a board at once, one owns it", async () => {
    const board = freshBoard();
    const people = Array.from({ length: 8 }, (_, i) => person(`p${i}`));
    const results = await Promise.all(people.map((who) => store.open(board, who)));
    expect(results.filter((result) => result === "owner")).toHaveLength(1);
    expect(results.filter((result) => result === "not-a-member")).toHaveLength(7);
    const owner = people[results.indexOf("owner")]!;
    expect(await store.list(board)).toEqual([{ userId: owner.userId, name: owner.name, role: "owner", addedAt: expect.any(Date) as Date }]);
  });

  it("REQ-001 AC-1: one person in many tabs owns the board in each", async () => {
    const board = freshBoard();
    const ada = person("ada");
    expect(new Set(await Promise.all(Array.from({ length: 8 }, () => store.open(board, ada))))).toEqual(new Set(["owner"]));
    expect(await store.list(board)).toHaveLength(1);
  });

  it("0000143 REQ-001 AC-1: only the owner deletes a board, and nobody opens or claims it again", async () => {
    const board = freshBoard();
    const [ada, grace, alan] = [person("ada"), person("grace"), person("alan")];
    await store.open(board, ada);
    await store.acceptInvite(board, await invite(board), grace);
    const open = await invite(board);
    expect([await store.deleteBoard(board, grace.userId), await store.deleteBoard(board, alan.userId)]).toEqual([null, null]);
    expect((await store.deleteBoard(board, ada.userId))?.sort()).toEqual([ada.userId, grace.userId].sort());
    expect(await store.deleteBoard(board, ada.userId)).toBeNull();
    for (const who of [ada, grace, alan]) expect(await store.open(board, who)).toBe("not-a-member");
    expect(await store.acceptInvite(board, open, alan)).toBe("invite-invalid");
    // An invite that the owner made in the same moment admits nobody either.
    expect(await store.acceptInvite(board, await invite(board), alan)).toBe("invite-invalid");
    expect([await store.list(board), await store.boardsOf(ada.userId)]).toEqual([[], []]);
  });

  it("0000150 REQ-002 AC-1: the owner hands the board on, stays as a member, and only once", async () => {
    const board = freshBoard();
    const [ada, grace, alan] = [person("ada"), person("grace"), person("alan")];
    await store.open(board, ada);
    await store.acceptInvite(board, await invite(board), grace);
    await store.acceptInvite(board, await invite(board), alan);
    await store.setRole(board, alan.userId, "viewer");
    expect(await store.transfer(board, grace.userId, alan.userId)).toBe("not-owner");
    expect(await store.transfer(board, ada.userId, ada.userId)).toBe("not-found");
    expect(await store.transfer(board, ada.userId, "nobody")).toBe("not-found");
    const both = await Promise.all([store.transfer(board, ada.userId, grace.userId), store.transfer(board, ada.userId, alan.userId)]);
    expect(both.filter((result) => result === "not-owner")).toHaveLength(1);
    const roles = Object.fromEntries((await store.list(board)).map(({ userId, role }) => [userId, role]));
    expect(roles[ada.userId]).toBe("member");
    expect(Object.values(roles).filter((role) => role === "owner")).toHaveLength(1);
    const owner = roles[grace.userId] === "owner" ? grace : alan;
    expect(await store.transfer(board, owner.userId, ada.userId)).toBe("member");
    expect(await store.role(board, ada.userId)).toBe("owner");
    // The former owner leaves as anyone can.
    expect(await store.remove(board, owner.userId)).toBe(true);
  });

  it("0000150 REQ-002 AC-2: an account at its cap gets no further board", async () => {
    const [ada, grace] = [person("ada"), person("grace")];
    const board = freshBoard();
    await store.open(board, ada);
    await store.acceptInvite(board, await invite(board), grace);
    for (let i = 0; i < MAX_OWNED_BOARDS; i += 1) await store.open(freshBoard(), grace);
    expect(await store.transfer(board, ada.userId, grace.userId)).toBe("too-many-boards");
    expect(await store.role(board, ada.userId)).toBe("owner");
  });

  it("REQ-001 AC-2: role never claims a board", async () => {
    const board = freshBoard();
    const ada = person("ada");
    expect(await store.role(board, ada.userId)).toBeNull();
    expect(await store.list(board)).toEqual([]);
    await store.open(board, ada);
    expect(await store.role(board, ada.userId)).toBe("owner");
    expect(await store.role(board, person("grace").userId)).toBeNull();
  });

  it("REQ-001: one account owns a capped number of boards, and still opens its own", async () => {
    const ada = person("ada");
    const first = freshBoard();
    expect(await store.open(first, ada)).toBe("owner");
    for (let i = 1; i < MAX_OWNED_BOARDS; i += 1) await store.open(freshBoard(), ada);
    const extra = freshBoard();
    expect(await store.open(extra, ada)).toBe("too-many-boards");
    expect(await store.list(extra)).toEqual([]);
    expect(await store.open(first, ada)).toBe("owner");
    expect(await store.open(extra, person("grace"))).toBe("owner");
  });

  it("REQ-001: parallel claims of one account hold the cap", async () => {
    const ada = person("ada");
    for (let i = 1; i < MAX_OWNED_BOARDS; i += 1) await store.open(freshBoard(), ada);
    const results = await Promise.all(Array.from({ length: 8 }, () => store.open(freshBoard(), ada)));
    expect(results.filter((result) => result === "owner")).toHaveLength(1);
    expect(results.filter((result) => result === "too-many-boards")).toHaveLength(7);
  });

  it("REQ-002 AC-1: of many people who use one invite at once, one joins", async () => {
    const board = freshBoard();
    await store.open(board, person("ada"));
    const hash = await invite(board);
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => store.acceptInvite(board, hash, person(`p${i}`))));
    expect(results.filter((result) => result === "member")).toHaveLength(1);
    expect(results.filter((result) => result === "invite-invalid")).toHaveLength(5);
    expect(await store.list(board)).toHaveLength(2);
  });

  it("REQ-002 AC-1: an invite fits its own board only, and an expired one admits nobody", async () => {
    const [board, other] = [freshBoard(), freshBoard()];
    await store.open(board, person("ada"));
    await store.open(other, person("ada"));
    const hash = await invite(board);
    const grace = person("grace");
    expect(await store.acceptInvite(other, hash, grace)).toBe("invite-invalid");
    expect(await store.acceptInvite(board, await invite(board, new Date(Date.now() - 1)), grace)).toBe("invite-invalid");
    expect(await store.role(board, grace.userId)).toBeNull();
    expect(await store.acceptInvite(board, hash, grace)).toBe("member");
  });

  it("REQ-002: a member who opens an invite link keeps their role and leaves the invite open", async () => {
    const board = freshBoard();
    const ada = person("ada");
    await store.open(board, ada);
    const hash = await invite(board);
    expect(await store.acceptInvite(board, hash, ada)).toBe("owner");
    expect(await store.acceptInvite(board, hash, person("grace"))).toBe("member");
  });

  it("REQ-002: a cancel voids every open invite of that board only", async () => {
    const [board, other] = [freshBoard(), freshBoard()];
    await store.open(board, person("ada"));
    await store.open(other, person("ada"));
    const [mine, theirs] = [await invite(board), await invite(other)];
    await store.cancelInvites(board);
    expect(await store.acceptInvite(board, mine, person("grace"))).toBe("invite-invalid");
    expect(await store.acceptInvite(other, theirs, person("grace"))).toBe("member");
  });

  it("REQ-002: a board holds a capped number of open invites, and expired ones free their place", async () => {
    const board = freshBoard();
    await store.open(board, person("ada"));
    await invite(board, new Date(Date.now() - 1));
    const results = await Promise.all(
      Array.from({ length: MAX_OPEN_INVITES + 5 }, () => store.createInvite(board, hashInvite(newInviteCode()), later())),
    );
    expect(results.filter(Boolean)).toHaveLength(MAX_OPEN_INVITES);
  });

  it("REQ-002: a full board refuses a person and keeps their invite open", async () => {
    const board = freshBoard();
    await store.open(board, person("ada"));
    const joined = [];
    for (let i = 1; i < MAX_MEMBERS; i += 1) {
      const who = person(`p${i}`);
      joined.push(who);
      expect(await store.acceptInvite(board, await invite(board), who)).toBe("member");
    }
    const hash = await invite(board);
    expect(await store.acceptInvite(board, hash, person("late"))).toBe("board-full");
    expect(await store.acceptInvite(board, hashInvite(newInviteCode()), person("late"))).toBe("invite-invalid");
    expect(await store.list(board)).toHaveLength(MAX_MEMBERS);
  });

  it("REQ-002 AC-3: a removal ends the membership and voids the open invites, and the owner stays", async () => {
    const board = freshBoard();
    const [ada, grace] = [person("ada"), person("grace")];
    await store.open(board, ada);
    await store.acceptInvite(board, await invite(board), grace);
    const spare = await invite(board);

    expect(await store.remove(board, ada.userId)).toBe(false);
    expect(await store.acceptInvite(board, spare, person("alan"))).toBe("member");
    const kept = await invite(board);
    expect(await store.remove(board, grace.userId)).toBe(true);
    expect(await store.remove(board, grace.userId)).toBe(false);
    expect(await store.open(board, grace)).toBe("not-a-member");
    expect(await store.acceptInvite(board, kept, grace)).toBe("invite-invalid");
    expect((await store.list(board)).map((member) => member.role)).toEqual(["owner", "member"]);
  });

  it("REQ-003: rolesOf names the boards a person belongs to", async () => {
    const [mine, theirs, open] = [freshBoard(), freshBoard(), freshBoard()];
    const ada = person("ada");
    await store.open(mine, ada);
    await store.open(theirs, person("grace"));
    expect(await store.rolesOf(ada.userId, [mine, theirs, open])).toEqual(new Map([[mine, "owner"]]));
    expect(await store.list(open)).toEqual([]);
  });

  it("REQ-004: an invite carries a role, and the owner changes it for anyone but themselves", async () => {
    const [board, grace] = [freshBoard(), person("grace")];
    const ada = person("ada");
    await store.open(board, ada);
    const hash = hashInvite(newInviteCode());
    expect(await store.createInvite(board, hash, later(), "viewer")).toBe(true);
    expect(await store.acceptInvite(board, hash, grace)).toBe("viewer");
    expect(await store.open(board, grace)).toBe("viewer");
    expect(await store.setRole(board, grace.userId, "member")).toBe(true);
    expect(await store.role(board, grace.userId)).toBe("member");
    expect([await store.setRole(board, ada.userId, "viewer"), await store.setRole(board, "nobody", "viewer")]).toEqual([false, false]);
    expect(await store.role(board, ada.userId)).toBe("owner");
    await store.setRole(board, grace.userId, "viewer");
    expect(await store.remove(board, grace.userId)).toBe(true);
  });

  it("REQ-004: boardsOf names every board of a person, with the role", async () => {
    const [mine, theirs] = [freshBoard(), freshBoard()];
    const [ada, grace] = [person("ada"), person("grace")];
    await store.open(mine, ada);
    await store.open(theirs, grace);
    await store.acceptInvite(theirs, await invite(theirs), ada);
    const found = await store.boardsOf(ada.userId);
    expect(new Map(found.map(({ board, role }) => [board, role]))).toEqual(new Map([[mine, "owner"], [theirs, "member"]]));
    expect(await store.boardsOf("nobody")).toEqual([]);
  });
}

describe("test-req-001-membership-store: the memory store", () => {
  contract(() => Promise.resolve(createMemoryMembership()));
});

describe("test-req-001-membership-store: codes and names", () => {
  it("a code holds 256 random bits, and its hash is not the code", () => {
    const code = newInviteCode();
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newInviteCode()).not.toBe(code);
    expect(hashInvite(code)).toHaveLength(32);
    expect(hashInvite(code).toString("base64url")).not.toBe(code);
  });

  it("a stored name keeps visible characters only, up to 64", () => {
    expect(memberName("Ada\u202E \u0000Lovelace")).toBe("Ada Lovelace");
    expect(memberName("x".repeat(80))).toHaveLength(64);
    expect(memberName(`${"x".repeat(63)}😀`)).toBe("x".repeat(63));
  });
});

describe.skipIf(ADMIN_URL === undefined)("test-req-001-membership-store: the PostgreSQL store", () => {
  let admin: pg.Client;
  let boards: BoardStore | undefined;
  const name = `member_test_${randomUUID().replaceAll("-", "")}`;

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
    boards = await openBoardStore(url.toString(), pino({ level: "silent" }));
    return boards.members;
  });

  it("0000143 REQ-001 AC-4: erases a deleted board once its time is over, and never gives its name away", async () => {
    const [gone, kept, ada] = [freshBoard(), freshBoard(), person("ada")];
    const picture = { type: "image/png", bytes: Buffer.from("x") };
    for (const board of [gone, kept]) {
      await boards!.members.open(board, ada);
      await boards!.store(board, new Uint8Array([1]), "Plan");
      await boards!.reset?.(board, new Uint8Array([1]), new Uint8Array([2]));
      await boards!.pictures?.add(board, "p", picture);
    }
    await boards!.members.deleteBoard(gone, ada.userId);
    await boards!.purge?.(new Date(Date.now() - 60_000));
    expect(await boards!.fetch(gone)).toEqual(new Uint8Array([2]));
    await boards!.purge?.(new Date(Date.now() + 60_000));
    expect(await boards!.purge?.(new Date(Date.now() + 60_000))).toBe(0);
    expect([await boards!.fetch(gone), await boards!.pictures?.get(gone, "p")]).toEqual([null, null]);
    expect([await boards!.fetch(kept), (await boards!.pictures?.get(kept, "p"))?.type]).toEqual([new Uint8Array([2]), "image/png"]);
    expect(await boards!.members.open(gone, ada)).toBe("not-a-member");
  });

  it("NFR-001: one query decides access for a known member", async () => {
    const board = freshBoard();
    const ada = person("ada");
    await boards!.members.open(board, ada);
    const query = vi.spyOn(pg.Pool.prototype, "query");
    expect(await boards!.members.open(board, ada)).toBe("owner");
    expect(query).toHaveBeenCalledTimes(1);
    query.mockRestore();
  });
});
