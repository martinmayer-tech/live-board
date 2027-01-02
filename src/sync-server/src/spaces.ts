import { MAX_OPEN_INVITES, memberName, roleInSpace, type BoardMember, type BoardRole, type GivenRole, type Person, type SpaceAccess } from "./membership.ts";

export const MAX_OWNED_SPACES = 20;
export const MAX_SPACE_MEMBERS = 200;
export const MAX_SPACE_BOARDS = 200;

export interface SpaceEntry {
  id: string;
  name: string;
  role: BoardRole;
}

/** The people of a space open its boards and use its templates (ADR-0147). `sync-server` owns the records. */
export interface SpaceStore {
  /** Makes a space, and its first person the owner. False when they own too many. */
  create(id: string, name: string, person: Person): Promise<boolean>;
  /** The spaces of a person, by name. */
  list(userId: string): Promise<SpaceEntry[]>;
  /** The space as the person sees it, or null for a person who isn't in it. */
  get(id: string, userId: string): Promise<SpaceEntry | null>;
  rename(id: string, name: string): Promise<void>;
  /** Deletes the space with its templates. Its boards stay with their owners. */
  remove(id: string): Promise<void>;
  people(id: string): Promise<BoardMember[]>;
  /** Gives a person another role. False for the owner or a person who isn't in the space. */
  setRole(id: string, userId: string, role: GivenRole): Promise<boolean>;
  /** Makes another person the owner, and the owner a member. */
  transfer(id: string, ownerId: string, userId: string): Promise<"done" | "not-found" | "too-many-spaces">;
  /** Takes a person out, and voids the open invites. False for the owner or a person who isn't in the space. */
  leave(id: string, userId: string): Promise<boolean>;
  /** False when the space has too many open invites. */
  invite(id: string, codeHash: Buffer, role: GivenRole, expiresAt: Date): Promise<boolean>;
  cancelInvites(id: string): Promise<void>;
  /** Uses an invite up. A person who is in the space already uses none. */
  join(id: string, codeHash: Buffer, person: Person): Promise<BoardRole | "invite-invalid" | "space-full">;
  /** The space of each board that the person reaches through their spaces. */
  boardsFor(userId: string): Promise<Map<string, string>>;
  /** Puts a board into the space, and takes it out of any other one. False when the space is full. */
  addBoard(id: string, board: string): Promise<boolean>;
  /** False when the board isn't in the space. */
  dropBoard(id: string, board: string): Promise<boolean>;
}

/** The boards that a person marked. */
export interface StarStore {
  of(userId: string): Promise<Set<string>>;
  set(userId: string, board: string, on: boolean): Promise<void>;
}

/** The key under which the templates of a space rest. An account id never holds a colon here, since Keycloak gives UUIDs. */
export const templateKey = (space: string): string => `space:${space}`;

export function createMemoryStars(): StarStore {
  const stars = new Map<string, Set<string>>();
  return {
    of: (userId) => Promise.resolve(new Set(stars.get(userId))),
    set(userId, board, on) {
      const own = stars.get(userId) ?? new Set();
      if (on) own.add(board);
      else own.delete(board);
      stars.set(userId, own);
      return Promise.resolve();
    },
  };
}

interface Space {
  name: string;
  people: Map<string, BoardMember>;
  invites: Map<string, { role: GivenRole; expiresAt: Date }>;
  boards: Set<string>;
}

/** Keeps spaces in memory, for a server without PostgreSQL. */
export function createMemorySpaces(): SpaceStore & { access: SpaceAccess } {
  const spaces = new Map<string, Space>();
  const hidden = new Set<string>();
  const owned = (userId: string) => [...spaces.values()].filter(({ people }) => people.get(userId)?.role === "owner").length;
  const entry = (id: string, userId: string): SpaceEntry | null => {
    const space = spaces.get(id);
    const role = space?.people.get(userId)?.role;
    return space && role ? { id, name: space.name, role } : null;
  };
  const add = (space: Space, person: Person, role: BoardRole) => space.people.set(person.userId, { userId: person.userId, name: memberName(person.name), role, addedAt: new Date() });
  // No method awaits, so parallel calls can't interleave.
  return {
    create(id, name, person) {
      if (owned(person.userId) >= MAX_OWNED_SPACES) return Promise.resolve(false);
      const space: Space = { name, people: new Map(), invites: new Map(), boards: new Set() };
      add(space, person, "owner");
      spaces.set(id, space);
      return Promise.resolve(true);
    },
    list: (userId) => Promise.resolve([...spaces.keys()].flatMap((id) => entry(id, userId) ?? []).sort((a, b) => a.name.localeCompare(b.name))),
    get: (id, userId) => Promise.resolve(entry(id, userId)),
    rename(id, name) {
      const space = spaces.get(id);
      if (space) space.name = name;
      return Promise.resolve();
    },
    remove(id) {
      spaces.delete(id);
      return Promise.resolve();
    },
    people: (id) => Promise.resolve([...(spaces.get(id)?.people.values() ?? [])].map((person) => ({ ...person }))),
    setRole(id, userId, role) {
      const person = spaces.get(id)?.people.get(userId);
      if (!person || person.role === "owner") return Promise.resolve(false);
      person.role = role;
      return Promise.resolve(true);
    },
    transfer(id, ownerId, userId) {
      const [owner, next] = [spaces.get(id)?.people.get(ownerId), spaces.get(id)?.people.get(userId)];
      if (owner?.role !== "owner" || !next || next === owner) return Promise.resolve("not-found");
      if (owned(userId) >= MAX_OWNED_SPACES) return Promise.resolve("too-many-spaces");
      [owner.role, next.role] = ["member", "owner"];
      return Promise.resolve("done");
    },
    leave(id, userId) {
      const space = spaces.get(id);
      const role = space?.people.get(userId)?.role;
      if (!space || !role || role === "owner") return Promise.resolve(false);
      space.people.delete(userId);
      space.invites.clear();
      return Promise.resolve(true);
    },
    invite(id, codeHash, role, expiresAt) {
      const invites = spaces.get(id)?.invites;
      if (!invites) return Promise.resolve(false);
      for (const [key, invite] of invites) if (invite.expiresAt <= new Date()) invites.delete(key);
      if (invites.size >= MAX_OPEN_INVITES) return Promise.resolve(false);
      invites.set(codeHash.toString("hex"), { role, expiresAt });
      return Promise.resolve(true);
    },
    cancelInvites(id) {
      spaces.get(id)?.invites.clear();
      return Promise.resolve();
    },
    join(id, codeHash, person) {
      const space = spaces.get(id);
      const role = space?.people.get(person.userId)?.role;
      if (role) return Promise.resolve(role);
      const invite = space?.invites.get(codeHash.toString("hex"));
      if (!space || !invite || invite.expiresAt <= new Date()) return Promise.resolve("invite-invalid");
      if (space.people.size >= MAX_SPACE_MEMBERS) return Promise.resolve("space-full");
      space.invites.delete(codeHash.toString("hex"));
      add(space, person, invite.role);
      return Promise.resolve(invite.role);
    },
    boardsFor: (userId) =>
      Promise.resolve(new Map([...spaces].flatMap(([id, { people, boards }]) => (people.has(userId) ? [...boards].map((board): [string, string] => [board, id]) : [])))),
    addBoard(id, board) {
      const space = spaces.get(id);
      if (!space || (!space.boards.has(board) && space.boards.size >= MAX_SPACE_BOARDS)) return Promise.resolve(false);
      for (const { boards } of spaces.values()) boards.delete(board);
      space.boards.add(board);
      return Promise.resolve(true);
    },
    dropBoard: (id, board) => Promise.resolve(spaces.get(id)?.boards.delete(board) ?? false),
    access: {
      peopleOf: (board) =>
        [...spaces].flatMap(([space, { people, boards }]) =>
          boards.has(board) && !hidden.has(board) ? [...people.values()].map((person) => ({ ...person, role: roleInSpace(person.role), space })) : [],
        ),
      boardsOf: (userId) => [...spaces.values()].flatMap(({ people, boards }) => (people.has(userId) ? [...boards].filter((board) => !hidden.has(board)) : [])),
      hide: (board) => void hidden.add(board),
      show: (board) => void hidden.delete(board),
    },
  };
}
