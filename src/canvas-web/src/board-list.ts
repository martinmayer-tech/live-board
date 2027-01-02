import { createApiCall, type FetchFn } from "./agent-tokens.ts";
import type { Sketch } from "board-model";
import type { BoardRole } from "./board-members.ts";

/** One board on the home page. */
export interface BoardEntry {
  id: string;
  title: string;
  /** Missing for a board that this browser remembers, since nobody owns a board without sign-in. */
  role?: BoardRole;
  /** The last change, or the last visit from this browser. Zero for a board that nobody wrote on. */
  at: number;
  /** The name of the owner. */
  owner?: string;
  starred?: boolean;
  /** The space that holds the board, if the person is in it (ADR-0147). */
  space?: string;
  /** True for a person who gets in through the space, and has no role of their own to give up. */
  viaSpace?: boolean;
  sketch?: Sketch;
}

export type Order = "changed" | "name" | "owner";

/** The boards in an order. Those with a star come first, and the last changed wins a tie. */
export function inOrder(boards: readonly BoardEntry[], order: Order): BoardEntry[] {
  const nameOf = (board: BoardEntry) => (order === "name" ? boardLabel(board) : order === "owner" ? (board.owner ?? "") : "");
  return [...boards].sort((a, b) => Number(b.starred ?? false) - Number(a.starred ?? false) || nameOf(a).localeCompare(nameOf(b)) || b.at - a.at);
}

/** Asks the server for the boards of the signed-in person (ADR-0121). */
export function createBoardList(base: string, accessToken: () => Promise<string>, fetchFn?: FetchFn): () => Promise<BoardEntry[]> {
  const call = createApiCall(base, accessToken, fetchFn);
  return async () => {
    const { boards } = (await (await call("/api/v1/boards", "GET")).json()) as { boards: (Omit<BoardEntry, "at"> & { updatedAt: string | null })[] };
    return boards.map(({ updatedAt, ...board }) => ({ ...board, at: updatedAt === null ? 0 : Date.parse(updatedAt) }));
  };
}

/** Deletes a board of the person for everyone, or takes the person off the board of someone else (ADR-0125). */
export function createBoardRemoval(base: string, userId: string, accessToken: () => Promise<string>, fetchFn?: FetchFn): (board: BoardEntry) => Promise<void> {
  const call = createApiCall(base, accessToken, fetchFn);
  return async ({ id, role }) => {
    await call(`/api/v1/boards/${id}${role === "owner" ? "" : `/members/${encodeURIComponent(userId)}`}`, "DELETE");
  };
}

const RECENT_KEY = "live-board:recent";
export const MAX_RECENT = 50;
type Keep = Pick<Storage, "getItem" | "setItem">;

/** The boards that this browser opened without sign-in, the last one first. */
export function recentBoards(open: () => Keep): BoardEntry[] {
  try {
    const saved: unknown = JSON.parse(open().getItem(RECENT_KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return (saved as Partial<BoardEntry>[]).flatMap((entry) =>
      typeof entry?.id === "string" && typeof entry.title === "string" && typeof entry.at === "number" ? [{ id: entry.id, title: entry.title, at: entry.at }] : [],
    );
  } catch {
    // A browser can refuse storage, and another page of the same address can write anything there.
    return [];
  }
}

function keepRecent(open: () => Keep, boards: BoardEntry[]): void {
  try {
    open().setItem(RECENT_KEY, JSON.stringify(boards.slice(0, MAX_RECENT)));
  } catch {
    // The home page then shows no history.
  }
}

const othersThan = (open: () => Keep, id: string) => recentBoards(open).filter((entry) => entry.id !== id);

export function rememberBoard(open: () => Keep, id: string, title: string, now = Date.now()): void {
  keepRecent(open, [{ id, title, at: now }, ...othersThan(open, id)]);
}

/** Takes a board off the list of this browser. The board itself stays. */
export function forgetBoard(open: () => Keep, id: string): void {
  keepRecent(open, othersThan(open, id));
}

/** The boards whose title or address holds every word of the search. */
export function findBoards(boards: readonly BoardEntry[], search: string): BoardEntry[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return boards.filter(({ id, title }) => words.every((word) => `${title} ${id}`.toLowerCase().includes(word)));
}

export const boardLabel = ({ id, title }: Pick<BoardEntry, "id" | "title">): string => title || (id === "lobby" ? "Lobby" : "Untitled board");
