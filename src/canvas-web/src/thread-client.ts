import type { Author, Pin } from "board-model";
import { createApiCall, type FetchFn } from "./agent-tokens.ts";
import { boardIdOf } from "./board-name.ts";

/** Asks the server to write comments, for a person who can't change the board itself (ADR-0143). */
export function createThreadClient(base: string, boardName: string, accessToken: () => Promise<string>, fetchFn?: FetchFn) {
  const call = createApiCall(base, accessToken, fetchFn);
  const threads = `/api/v1/boards/${boardIdOf(boardName)}/threads`;
  return {
    /** Starts a thread, and returns its id. */
    async start({ x, y, on }: Pin, text: string, to: readonly Author[]): Promise<string> {
      return ((await (await call(threads, "POST", { x, y, on, text, to })).json()) as { id: string }).id;
    },
    async answer(thread: string, text: string, to: readonly Author[]): Promise<void> {
      await call(`${threads}/${thread}/messages`, "POST", { text, to });
    },
    async resolve(thread: string, resolved: boolean): Promise<void> {
      await call(`${threads}/${thread}`, "POST", { resolved });
    },
    async remove(thread: string, message: string): Promise<void> {
      await call(`${threads}/${thread}/messages/${message}`, "DELETE");
    },
  };
}

export type ThreadClient = ReturnType<typeof createThreadClient>;
