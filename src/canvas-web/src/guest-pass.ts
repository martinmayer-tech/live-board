import { createApiCall, type FetchFn } from "./agent-tokens.ts";
import type { GivenRole } from "./board-members.ts";

/** What the server gives a visitor of an open link (ADR-0143). */
export interface GuestPass {
  token: string;
  board: string;
  role: GivenRole;
  userId: string;
  name: string;
  expiresAt: string;
}

/** Trades the code of a link, a name, and a password for a pass. A refusal throws TokenApiError. */
export async function enterAsGuest(base: string, visit: { code: string; name: string; password?: string }, fetchFn?: FetchFn): Promise<GuestPass> {
  return (await (await createApiCall(base, undefined, fetchFn)("/api/v1/guests", "POST", visit)).json()) as GuestPass;
}

const PASS = "live-board:guest:";
const NAME = "live-board:guest-name";
type Keep = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Keeps the pass of each link, so a reload asks for nothing. A browser that refuses storage asks each time. */
export function createPassKeep(open: () => Keep) {
  const attempt = <T>(run: (store: Keep) => T): T | null => {
    try {
      return run(open());
    } catch {
      return null;
    }
  };
  return {
    get: (code: string, now = Date.now()): GuestPass | null =>
      attempt((store) => {
        const pass = JSON.parse(store.getItem(PASS + code) ?? "null") as GuestPass | null;
        return pass && new Date(pass.expiresAt).getTime() > now ? pass : null;
      }),
    set: (code: string, pass: GuestPass) => void attempt((store) => store.setItem(PASS + code, JSON.stringify(pass))),
    drop: (code: string) => void attempt((store) => store.removeItem(PASS + code)),
    name: (): string => attempt((store) => store.getItem(NAME)) ?? "",
    setName: (name: string) => void attempt((store) => store.setItem(NAME, name)),
  };
}

export type PassKeep = ReturnType<typeof createPassKeep>;
