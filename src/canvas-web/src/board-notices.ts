import { createApiCall, type FetchFn } from "./agent-tokens.ts";

/** What the person hasn't seen yet, as `GET /api/v1/notices` lists it (ADR-0137). */
export interface Notice {
  board: string;
  title: string;
  /** The thread of the comment, or the object that calls the person. */
  thread: string;
  message: string;
  kind: "mention" | "answer" | "follow" | "object" | "card";
  author: string;
  words: string;
  at: string;
}

/** What happened, between the name of a person and that of a board. */
export const NEWS: Readonly<Record<Notice["kind"], string>> = {
  mention: "named you on",
  answer: "answered you on",
  follow: "wrote a comment on",
  object: "named you in an object on",
  card: "gave you a task on",
};
/** True for news about an object, and false for a comment. */
export const isCall = ({ kind }: Pick<Notice, "kind">): boolean => kind === "object" || kind === "card";

/** The mails that a person gets. `address` is null without a confirmed one. */
export type MailState = { on: false } | { on: true; choice: "soon" | "daily" | "never"; address: string | null };

/** The work of one person in one stretch of time (ADR-0148). */
export interface Work {
  id: string;
  name: string;
  added: number;
  changed: number;
  deleted: number;
  items: string[];
  endedAt: string;
}

export interface NoticeClient {
  /** The notices of the person, the newest first. */
  list(): Promise<Notice[]>;
  /** Clears all of them, or those of one thread. */
  clear(board?: string, thread?: string): Promise<void>;
  mail(): Promise<MailState>;
  chooseMail(choice: "soon" | "daily" | "never"): Promise<void>;
  /** Whether the person hears of each comment on a board. */
  follows(board: string): Promise<boolean>;
  follow(board: string, on: boolean): Promise<void>;
  /** Who did what on a board, the newest first. */
  work(board: string): Promise<Work[]>;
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
    async mail() {
      return (await (await call("/api/v1/mail", "GET")).json()) as MailState;
    },
    async chooseMail(choice) {
      await call("/api/v1/mail", "POST", { choice });
    },
    async follows(board) {
      return ((await (await call(`/api/v1/boards/${board}/follow`, "GET")).json()) as { following: boolean }).following;
    },
    async follow(board, on) {
      await call(`/api/v1/boards/${board}/follow`, on ? "POST" : "DELETE");
    },
    async work(board) {
      return ((await (await call(`/api/v1/boards/${board}/activity`, "GET")).json()) as { activity: Work[] }).activity;
    },
  };
}
