import { randomUUID } from "node:crypto";

/** The server keeps a version by itself once in this much work (ADR-0133). */
export const VERSION_EVERY_MS = 5 * 60_000;
/** The versions with a name that one board holds. */
export const MAX_NAMED_VERSIONS = 30;
/** Automatic versions that stay: the newest, then the last of each hour, then the last of each day in UTC. */
const KEEP_NEWEST = 6;
const KEEP_HOURS = 12;
const KEEP_DAYS = 14;

export interface BoardVersion {
  id: string;
  /** Empty for a version that the server kept by itself. */
  name: string;
  /** The account that named it, or null. */
  authorId: string | null;
  author: string;
  /** When the board looked like this. */
  createdAt: Date;
}

interface Author {
  userId: string;
  name: string;
}

/** Older states of each board. `sync-server` alone reads and writes them. */
export interface VersionStore {
  /** The versions of a board, the newest first. */
  list(board: string): Promise<BoardVersion[]>;
  state(board: string, id: string): Promise<Uint8Array | null>;
  /** Keeps a state now. An empty name makes an automatic version. Returns "full" when no more names fit. */
  add(board: string, state: Uint8Array, name: string, author: Author): Promise<BoardVersion | "full">;
  /** Gives a version a name, which keeps it until someone deletes it. */
  rename(board: string, id: string, name: string, author: Author): Promise<"done" | "full" | "not-found">;
  /** Deletes a version with a name. With `authorId`, only one that this account named. */
  remove(board: string, id: string, authorId?: string): Promise<boolean>;
}

/**
 * The automatic versions that no rule keeps. Newest-only would let one person push out every good state in an
 * hour, so hours and days count as well, as for the archive (ADR-0095).
 */
export function expiredVersions(versions: readonly { id: string; createdAt: Date }[]): string[] {
  const sorted = [...versions].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const kept = new Set(sorted.slice(0, KEEP_NEWEST).map(({ id }) => id));
  for (const [length, count] of [[13, KEEP_HOURS], [10, KEEP_DAYS]] as const) {
    const spans = new Set<string>();
    for (const { id, createdAt } of sorted) {
      const span = createdAt.toISOString().slice(0, length);
      if (spans.has(span)) continue;
      if (spans.size === count) break;
      spans.add(span);
      kept.add(id);
    }
  }
  return sorted.filter(({ id }) => !kept.has(id)).map(({ id }) => id);
}

export interface MemoryVersions extends VersionStore {
  /** Keeps the state that a store is about to replace, if the last automatic version is old enough. */
  keep(board: string, state: Uint8Array, at: Date): void;
}

/** The versions of a server without a database. A restart loses them, as it loses the boards. */
export function createMemoryVersions(): MemoryVersions {
  const boards = new Map<string, (BoardVersion & { state: Uint8Array })[]>();
  const of = (board: string) => boards.get(board) ?? [];
  const isFull = (board: string) => of(board).filter(({ name }) => name).length >= MAX_NAMED_VERSIONS;
  const put = (board: string, version: BoardVersion & { state: Uint8Array }) => {
    const all = [version, ...of(board)].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const expired = new Set(expiredVersions(all.filter(({ name }) => !name)));
    boards.set(board, all.filter(({ id }) => !expired.has(id)));
  };
  const shown = ({ id, name, authorId, author, createdAt }: BoardVersion): BoardVersion => ({ id, name, authorId, author, createdAt });
  return {
    keep(board, state, at) {
      const last = of(board).find(({ name }) => !name);
      if (last && at.getTime() - last.createdAt.getTime() < VERSION_EVERY_MS) return;
      put(board, { id: randomUUID(), name: "", authorId: null, author: "", createdAt: at, state });
    },
    list: (board) => Promise.resolve(of(board).map(shown)),
    state: (board, id) => Promise.resolve(of(board).find((version) => version.id === id)?.state ?? null),
    add(board, state, name, { userId, name: author }) {
      if (name && isFull(board)) return Promise.resolve("full" as const);
      const version = { id: randomUUID(), name, authorId: userId, author, createdAt: new Date(), state };
      put(board, version);
      return Promise.resolve(shown(version));
    },
    rename(board, id, name, { userId, name: author }) {
      const version = of(board).find((each) => each.id === id);
      if (!version) return Promise.resolve("not-found" as const);
      if (!version.name && isFull(board)) return Promise.resolve("full" as const);
      Object.assign(version, { name, authorId: userId, author });
      return Promise.resolve("done" as const);
    },
    remove(board, id, authorId) {
      const left = of(board).filter((version) => version.id !== id || !version.name || (authorId !== undefined && version.authorId !== authorId));
      const removed = left.length < of(board).length;
      boards.set(board, left);
      return Promise.resolve(removed);
    },
  };
}
