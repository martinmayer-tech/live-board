import { createApiCall, type FetchFn } from "./agent-tokens.ts";
import { boardIdOf } from "./board-name.ts";

export type BoardRole = "owner" | "member" | "commenter" | "viewer";
/** The roles that an owner gives to others. */
export type GivenRole = Exclude<BoardRole, "owner">;

/** One member, as `GET /api/v1/boards/{id}/members` lists it. */
export interface BoardMember {
  userId: string;
  name: string;
  role: BoardRole;
  addedAt: string;
  /** The space that lets the person in (ADR-0147). Only the space changes their role then. */
  space?: string;
}

/** The open link of a board, as its owner sees it (ADR-0143). */
export interface BoardLink {
  code: string;
  role: GivenRole;
  hasPassword: boolean;
  expiresAt: string | null;
}

export interface LinkWish {
  role: GivenRole;
  expiresInDays: number | null;
  /** Null takes the password away. Undefined keeps it. */
  password?: string | null;
}

/** Calls the member, invite, and link routes of one board with the person's sign-in token (ADR-0093). */
export function createMemberClient(base: string, boardName: string, accessToken: () => Promise<string>, fetchFn?: FetchFn) {
  const call = createApiCall(base, accessToken, fetchFn);
  const board = `/api/v1/boards/${boardIdOf(boardName)}`;
  return {
    async list(): Promise<{ role: BoardRole; members: BoardMember[] }> {
      return (await (await call(`${board}/members`, "GET")).json()) as { role: BoardRole; members: BoardMember[] };
    },
    /** Creates a one-time invite for a role, and returns its code. */
    async invite(role: GivenRole = "member"): Promise<string> {
      return ((await (await call(`${board}/invites`, "POST", { role })).json()) as { code: string }).code;
    },
    async cancelInvites(): Promise<void> {
      await call(`${board}/invites`, "DELETE");
    },
    /** The open link, or null without one. */
    async link(): Promise<BoardLink | null> {
      return ((await (await call(`${board}/link`, "GET")).json()) as { link: BoardLink | null }).link;
    },
    /** Opens a link, or changes the open one. */
    async saveLink(wish: LinkWish): Promise<BoardLink> {
      return ((await (await call(`${board}/link`, "POST", wish)).json()) as { link: BoardLink }).link;
    },
    async closeLink(): Promise<void> {
      await call(`${board}/link`, "DELETE");
    },
    /** What the person may do on the board now. */
    async access(): Promise<BoardRole> {
      return ((await (await call(`${board}/access`, "GET")).json()) as { role: BoardRole }).role;
    },
    /** Uses an invite code to become a member. */
    async join(invite: string): Promise<void> {
      await call(`${board}/members`, "POST", { invite });
    },
    /** With the role `owner`, the caller hands the board on and stays as a member (ADR-0134). */
    async setRole(userId: string, role: BoardRole): Promise<void> {
      await call(`${board}/members/${encodeURIComponent(userId)}`, "POST", { role });
    },
    async remove(userId: string): Promise<void> {
      await call(`${board}/members/${encodeURIComponent(userId)}`, "DELETE");
    },
  };
}

export type MemberClient = ReturnType<typeof createMemberClient>;
