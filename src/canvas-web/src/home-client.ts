import type { Sketch } from "board-model";
import { createApiCall, TokenApiError, type FetchFn } from "./agent-tokens.ts";
import type { BoardMember, BoardRole, GivenRole } from "./board-members.ts";

/** A group with shared boards, as the person sees it (ADR-0147). */
export interface SpaceEntry {
  id: string;
  name: string;
  role: BoardRole;
}

/** A deleted board that can still come back. */
export interface BinEntry {
  id: string;
  title: string;
  deletedAt: string;
  endsAt: string;
}

/** A board that holds the words of a search, with the objects that say them. */
export interface FoundBoard {
  id: string;
  title: string;
  places: { item: string; words: string }[];
}

export type { Sketch };

/** Calls the routes for spaces, stars, the bin, and the search with the sign-in token of the person. */
export function createHomeClient(base: string, userId: string, accessToken: () => Promise<string>, fetchFn?: FetchFn) {
  const call = createApiCall(base, accessToken, fetchFn);
  const read = async <T>(path: string, method = "GET", body?: unknown) => (await (await call(`/api/v1/${path}`, method, body)).json()) as T;
  const act = async (path: string, method: string, body?: unknown): Promise<void> => {
    await call(`/api/v1/${path}`, method, body);
  };
  const person = (space: string, id: string) => `spaces/${space}/members/${encodeURIComponent(id)}`;
  return {
    userId,
    star: (board: string, on: boolean) => act(`boards/${board}/star`, on ? "POST" : "DELETE"),
    bin: async () => (await read<{ boards: BinEntry[] }>("bin")).boards,
    restore: (board: string) => act(`bin/${board}`, "POST"),
    search: async (words: string) => (await read<{ boards: FoundBoard[] }>("search", "POST", { words })).boards,
    spaces: async () => (await read<{ spaces: SpaceEntry[] }>("spaces")).spaces,
    createSpace: (name: string) => read<SpaceEntry>("spaces", "POST", { name }),
    renameSpace: (space: string, name: string) => act(`spaces/${space}`, "POST", { name }),
    deleteSpace: (space: string) => act(`spaces/${space}`, "DELETE"),
    people: async (space: string) => (await read<{ members: BoardMember[] }>(`spaces/${space}/members`)).members,
    invite: async (space: string, role: GivenRole) => (await read<{ code: string }>(`spaces/${space}/invites`, "POST", { role })).code,
    cancelInvites: (space: string) => act(`spaces/${space}/invites`, "DELETE"),
    join: (space: string, invite: string) => act(`spaces/${space}/members`, "POST", { invite }),
    /** With the role `owner`, the caller hands the space on and stays as a member. */
    setRole: (space: string, id: string, role: BoardRole) => act(person(space, id), "POST", { role }),
    leave: (space: string, id = userId) => act(person(space, id), "DELETE"),
    addBoard: (space: string, board: string) => act(`spaces/${space}/boards/${board}`, "POST"),
    dropBoard: (space: string, board: string) => act(`spaces/${space}/boards/${board}`, "DELETE"),
  };
}

export type HomeClient = ReturnType<typeof createHomeClient>;

const WHY_NOT: Readonly<Record<string, string>> = {
  "not-owner": "Only the owner can do this.",
  "read-only": "Your role in this space doesn't allow it.",
  "not-found": "This is no longer here. Load the page again.",
  "too-many-spaces": "One person owns 20 spaces at most.",
  "too-many-boards": "There is no room for one more board.",
  "too-many-invites": "This space has 20 open invites. Cancel them first.",
  "invite-invalid": "This invite link was used, cancelled, or is out of date. Ask for a new one.",
  "space-full": "This space has 200 people, which is the limit.",
};

/** What went wrong, in words for the person. */
export const whyNot = (error: unknown): string => (error instanceof TokenApiError && WHY_NOT[error.code]) || "That didn't work. Try again soon.";

/** An invite to a space is `#space={id}&invite={code}`. Servers never see a fragment, so no log holds the code. */
const SPACE_HASH = /^#space=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})&invite=([A-Za-z0-9_-]{43})$/;

export function spaceInviteFromHash(hash: string): { space: string; code: string } | null {
  const [, space, code] = SPACE_HASH.exec(hash) ?? [];
  return space && code ? { space, code } : null;
}

export function spaceInviteLink(pageUrl: string, space: string, code: string): string {
  const { origin, pathname } = new URL(pageUrl);
  return `${origin}${pathname}#space=${space}&invite=${code}`;
}
