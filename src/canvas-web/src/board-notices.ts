import { createApiCall, type FetchFn } from "./agent-tokens.ts";

/** A comment that the person hasn't seen yet, as `GET /api/v1/notices` lists it (ADR-0137). */
export interface Notice {
  board: string;
  title: string;
  thread: string;
  message: string;
  kind: "mention" | "answer";
  author: string;
  words: string;
  at: string;
}

export interface NoticeClient {
  /** The notices of the person, the newest first. */
  list(): Promise<Notice[]>;
  /** Clears all of them, or those of one thread. */
  clear(board?: string, thread?: string): Promise<void>;
}

export function createNoticeClient(base: string, accessToken: () => Promise<string>, fetchFn?: FetchFn): NoticeClient {
  const call = createApiCall(base, accessToken, fetchFn);
  return {
    async list() {
      return ((await (await call("/api/v1/notices", "GET")).json()) as { notices: Notice[] }).notices;
    },
    async clear(board, thread) {
      const query = board && thread ? `?${new URLSearchParams({ board, thread }).toString()}` : "";
      await call(`/api/v1/notices${query}`, "DELETE");
    },
  };
}
