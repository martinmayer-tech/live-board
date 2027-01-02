import { createHash, randomBytes } from "node:crypto";
import { MAX_NAME_LENGTH } from "board-model";
import { Unauthorised } from "./auth.ts";

/** An invite admits one person within this time (ADR-0093). */
export const INVITE_MS = 7 * 86_400_000;
export const MAX_OPEN_INVITES = 20;
export const MAX_MEMBERS = 100;
/** Stops one account from taking every guessable board name (ADR-0093). */
export const MAX_OWNED_BOARDS = 200;

/** A viewer sees the board and hears its people, and changes nothing (ADR-0121). A commenter also writes comments (ADR-0143). */
export type BoardRole = "owner" | "member" | "commenter" | "viewer";
/** The roles that an owner gives to others. */
export type GivenRole = Exclude<BoardRole, "owner">;
/** True for a role that changes the board itself. */
export const canWrite = (role: BoardRole | undefined): boolean => role === "owner" || role === "member";
/** Why the server keeps a signed-in person off a board. */
export type BoardRefusalReason = "not-a-member" | "too-many-boards";

export interface Person {
  userId: string;
  name: string;
}

export interface BoardMember extends Person {
  role: BoardRole;
  addedAt: Date;
  /** The space that lets the person in, when their own role is no higher (ADR-0147). */
  space?: string;
}

/** A board that its owner deleted, while it can still come back. */
export interface DeletedBoard {
  board: string;
  deletedAt: Date;
}

/** The token is good, but its person may not open this board. */
export class BoardRefused extends Unauthorised {
  readonly reason: BoardRefusalReason;
  constructor(reason: BoardRefusalReason) {
    super(reason);
    this.reason = reason;
  }
}

/** Keeps the owner, members, and open invites of each board, by document name (ADR-0093). `sync-server` owns the records. */
export interface MembershipStore {
  /** The person's role. A board with no recorded member takes the person as its owner, in one step. */
  open(board: string, person: Person): Promise<BoardRole | BoardRefusalReason>;
  /** The person's role, or null. Never claims the board. */
  role(board: string, userId: string): Promise<BoardRole | null>;
  /** The person's role on each board of the list that they belong to. Never claims one. */
  rolesOf(userId: string, boards: readonly string[]): Promise<Map<string, BoardRole>>;
  /** Every board of the person, the newest first. */
  boardsOf(userId: string): Promise<{ board: string; role: BoardRole; space?: string }[]>;
  /** The name of the owner of each board of the list. */
  ownersOf(boards: readonly string[]): Promise<Map<string, string>>;
  /** The owner first, then the members in the order they joined, with the people of the space of the board. */
  list(board: string): Promise<BoardMember[]>;
  /** Gives a member another role. False for the owner or a person who isn't a member. */
  setRole(board: string, userId: string, role: GivenRole): Promise<boolean>;
  /** Makes a member the owner, and the owner a member, in one step (ADR-0134). The new owner's role before that, or why it didn't happen. */
  transfer(board: string, ownerId: string, userId: string): Promise<GivenRole | "not-owner" | "not-found" | "too-many-boards">;
  /** Removes a member and voids the board's open invites. False for the owner or a person who isn't a member. */
  remove(board: string, userId: string): Promise<boolean>;
  /** Removes everyone, voids the invites, and keeps the board name closed for good. The former members, or null unless the person owns the board. */
  deleteBoard(board: string, ownerId: string): Promise<string[] | null>;
  /** The boards that the person deleted and that are still whole, the last one first (ADR-0147). */
  deletedBy(userId: string): Promise<DeletedBoard[]>;
  /** Brings a board back with its people. False when it is not in the bin of the person. */
  restore(board: string, ownerId: string): Promise<boolean | "too-many-boards">;
  /** Records an invite by its hash. False when the board already holds `MAX_OPEN_INVITES`. */
  createInvite(board: string, codeHash: Buffer, expiresAt: Date, role?: GivenRole): Promise<boolean>;
  cancelInvites(board: string): Promise<void>;
  /** Uses up the invite and adds the person in its role, in one step. A person who is already a member uses none. */
  acceptInvite(board: string, codeHash: Buffer, person: Person): Promise<BoardRole | "invite-invalid" | "board-full">;
}

export function newInviteCode(): string {
  return randomBytes(32).toString("base64url");
}

/** The store keeps this hash, so a copy of the table admits nobody. A code is random, so it needs no salt. */
export function hashInvite(code: string): Buffer {
  return createHash("sha256").update(code).digest();
}

// Visible text only, as for presence names, so a name can't reorder or hide its letters (ADR-0091).
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;

/** The name that the member list shows for an account. */
export function memberName(name: string): string {
  return name.replace(HIDDEN_CHARACTERS, "").slice(0, MAX_NAME_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
}

const RANKS: readonly BoardRole[] = ["owner", "member", "commenter", "viewer"];
/** The role of a person on the boards of their space. Nobody owns a board through a space (ADR-0147). */
export const roleInSpace = (role: BoardRole): GivenRole => (role === "owner" ? "member" : role);

/** What the memory store asks about spaces. */
export interface SpaceAccess {
  /** The people who get in through the space of a board, with their role on the board. */
  peopleOf(board: string): BoardMember[];
  boardsOf(userId: string): string[];
  /** Takes a deleted board out of its space, or puts it back. */
  hide(board: string): void;
  show(board: string): void;
}
const NO_SPACES: SpaceAccess = { peopleOf: () => [], boardsOf: () => [], hide: () => undefined, show: () => undefined };

/** Keeps membership in memory, for a server without PostgreSQL. A restart drops it with the boards. */
export function createMemoryMembership(spaces: SpaceAccess = NO_SPACES): MembershipStore {
  const boards = new Map<string, Map<string, BoardMember>>();
  const invites = new Map<string, Map<string, { expiresAt: Date; role: GivenRole }>>();
  const deleted = new Map<string, { by: string; at: Date; people: Map<string, BoardMember> }>();
  const membersOf = (board: string) => boards.get(board) ?? new Map<string, BoardMember>();
  /** Everyone who gets in, each with the higher one of their roles. */
  const accessOf = (board: string) => {
    const everyone = new Map(membersOf(board));
    for (const person of spaces.peopleOf(board)) {
      const own = everyone.get(person.userId);
      if (!own || RANKS.indexOf(person.role) < RANKS.indexOf(own.role)) everyone.set(person.userId, person);
    }
    return everyone;
  };
  const roleOf = (board: string, userId: string) => accessOf(board).get(userId)?.role ?? null;
  const ownRole = (board: string, userId: string) => membersOf(board).get(userId)?.role ?? null;
  const add = (board: string, person: Person, role: BoardRole) => {
    const members = membersOf(board);
    members.set(person.userId, { userId: person.userId, name: memberName(person.name), role, addedAt: new Date() });
    boards.set(board, members);
  };
  const openInvites = (board: string) => {
    const open = new Map([...(invites.get(board) ?? [])].filter(([, { expiresAt }]) => expiresAt > new Date()));
    invites.set(board, open);
    return open;
  };
  const ownedBy = (userId: string) => [...boards.values()].filter((members) => members.get(userId)?.role === "owner").length;
  // No method awaits, so parallel calls can't interleave.
  return {
    open(board, person) {
      const role = roleOf(board, person.userId);
      if (role) return Promise.resolve(role);
      if (deleted.has(board) || membersOf(board).size > 0) return Promise.resolve("not-a-member");
      if (ownedBy(person.userId) >= MAX_OWNED_BOARDS) return Promise.resolve("too-many-boards");
      add(board, person, "owner");
      return Promise.resolve("owner");
    },
    role: (board, userId) => Promise.resolve(roleOf(board, userId)),
    rolesOf: (userId, names) =>
      Promise.resolve(new Map(names.flatMap((board) => {
        const role = roleOf(board, userId);
        return role ? [[board, role]] : [];
      }))),
    boardsOf: (userId) =>
      Promise.resolve([...new Set([...boards.keys(), ...spaces.boardsOf(userId)])].flatMap((board) => {
        const found = accessOf(board).get(userId);
        return found ? [{ board, role: found.role, ...(found.space === undefined ? {} : { space: found.space }) }] : [];
      }).reverse()),
    ownersOf: (names) =>
      Promise.resolve(new Map(names.flatMap((board) => {
        const owner = [...membersOf(board).values()].find(({ role }) => role === "owner");
        return owner ? [[board, owner.name]] : [];
      }))),
    list: (board) => Promise.resolve([...accessOf(board).values()].map((member) => ({ ...member }))),
    setRole(board, userId, role) {
      const member = membersOf(board).get(userId);
      if (!member || member.role === "owner") return Promise.resolve(false);
      member.role = role;
      return Promise.resolve(true);
    },
    transfer(board, ownerId, userId) {
      const [owner, next] = [membersOf(board).get(ownerId), membersOf(board).get(userId)];
      if (owner?.role !== "owner") return Promise.resolve("not-owner");
      if (!next || next.role === "owner") return Promise.resolve("not-found");
      if (ownedBy(userId) >= MAX_OWNED_BOARDS) return Promise.resolve("too-many-boards");
      const before = next.role;
      [owner.role, next.role] = ["member", "owner"];
      return Promise.resolve(before);
    },
    remove(board, userId) {
      if ([null, "owner"].includes(ownRole(board, userId))) return Promise.resolve(false);
      membersOf(board).delete(userId);
      invites.delete(board);
      return Promise.resolve(true);
    },
    deleteBoard(board, ownerId) {
      if (ownRole(board, ownerId) !== "owner") return Promise.resolve(null);
      const former = [...accessOf(board).keys()];
      deleted.set(board, { by: ownerId, at: new Date(), people: membersOf(board) });
      spaces.hide(board);
      boards.delete(board);
      invites.delete(board);
      return Promise.resolve(former);
    },
    deletedBy: (userId) =>
      Promise.resolve([...deleted].flatMap(([board, { by, at }]) => (by === userId ? [{ board, deletedAt: at }] : [])).reverse()),
    restore(board, ownerId) {
      const found = deleted.get(board);
      if (found?.by !== ownerId) return Promise.resolve(false);
      if (ownedBy(ownerId) >= MAX_OWNED_BOARDS) return Promise.resolve("too-many-boards");
      boards.set(board, found.people);
      deleted.delete(board);
      spaces.show(board);
      return Promise.resolve(true);
    },
    createInvite(board, codeHash, expiresAt, role = "member") {
      const open = openInvites(board);
      if (open.size >= MAX_OPEN_INVITES) return Promise.resolve(false);
      open.set(codeHash.toString("hex"), { expiresAt, role });
      return Promise.resolve(true);
    },
    cancelInvites(board) {
      invites.delete(board);
      return Promise.resolve();
    },
    acceptInvite(board, codeHash, person) {
      const role = ownRole(board, person.userId);
      if (role) return Promise.resolve(role);
      const open = openInvites(board);
      const key = codeHash.toString("hex");
      const invite = open.get(key);
      // The owner may have deleted the board while they also made an invite.
      if (!invite || deleted.has(board)) return Promise.resolve("invite-invalid");
      if (membersOf(board).size >= MAX_MEMBERS) return Promise.resolve("board-full");
      open.delete(key);
      add(board, person, invite.role);
      return Promise.resolve(invite.role);
    },
  };
}
