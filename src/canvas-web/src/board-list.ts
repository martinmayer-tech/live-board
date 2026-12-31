import { createApiCall, type FetchFn } from "./agent-tokens.ts";
import type { BoardRole } from "./board-members.ts";

/** One board on the home page. */
export interface BoardEntry {
  id: string;
  title: string;
  /** Missing for a board that this browser remembers, since nobody owns a board without sign-in. */
  role?: BoardRole;
  /** The last change, or the last visit from this browser. Zero for a board that nobody wrote on. */
  at: number;
}

/** Asks the server for the boards of the signed-in person (ADR-0121). */
export function createBoardList(base: string, accessToken: () => Promise<string>, fetchFn?: FetchFn): () => Promise<BoardEntry[]> {
  const call = createApiCall(base, accessToken, fetchFn);
  return async () => {
    const { boards } = (await (await call("/api/v1/boards", "GET")).json()) as { boards: { id: string; title: string; role: BoardRole; updatedAt: string | null }[] };
    return boards.map(({ id, title, role, updatedAt }) => ({ id, title, role, at: updatedAt === null ? 0 : Date.parse(updatedAt) }));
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

export function rememberBoard(open: () => Keep, id: string, title: string, now = Date.now()): void {
  const rest = recentBoards(open).filter((entry) => entry.id !== id);
  try {
    open().setItem(RECENT_KEY, JSON.stringify([{ id, title, at: now }, ...rest].slice(0, MAX_RECENT)));
  } catch {
    // The home page then shows no history.
  }
}

/** The boards whose title or address holds every word of the search. */
export function findBoards(boards: readonly BoardEntry[], search: string): BoardEntry[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return boards.filter(({ id, title }) => words.every((word) => `${title} ${id}`.toLowerCase().includes(word)));
}

export const boardLabel = ({ id, title }: Pick<BoardEntry, "id" | "title">): string => title || (id === "lobby" ? "Lobby" : "Untitled board");
