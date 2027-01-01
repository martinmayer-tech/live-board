import { COMMENTS_ROOT, listThreads, type Message, type Thread } from "board-model";
import type { Logger } from "pino";
import type * as Y from "yjs";
import type { ConnectionUser } from "./auth.ts";
import { memberName, type MembershipStore } from "./membership.ts";

/** The most notices that one person has. A new one pushes out the oldest. */
export const MAX_NOTICES = 100;
/** A notice that nobody read goes after this time. */
export const NOTICE_MS = 30 * 86_400_000;
export const MAX_NOTICE_WORDS = 200;
/** One change can carry many messages, such as those of a long time without a network. The newest count. */
const MAX_MESSAGES_PER_CHANGE = 20;

/** A comment that one person hasn't seen yet (ADR-0137). */
export interface Notice {
  board: string;
  userId: string;
  message: string;
  thread: string;
  /** The message names the person, or it follows one of theirs in a thread. */
  kind: "mention" | "answer";
  author: string;
  words: string;
  createdAt: Date;
}

/** The notices of each person. `sync-server` alone reads and writes them. */
export interface NoticeStore {
  /** Keeps the notices. One that the store holds already stays as it is. */
  add(notices: readonly Notice[]): Promise<void>;
  /** The notices of a person, the newest first. */
  list(userId: string): Promise<Notice[]>;
  /** Removes the notices of a person: all, those of a board, or those of a thread. */
  clear(userId: string, board?: string, thread?: string): Promise<void>;
  /** Removes the notices about messages that someone deleted. */
  drop(board: string, messages: readonly string[]): Promise<void>;
  /** Removes each notice from before a time. */
  expire(before: Date): Promise<void>;
}

/** The notices of a server without a database. A restart loses them, as it loses the boards. */
export function createMemoryNotices(): NoticeStore {
  let all: Notice[] = [];
  const keep = (test: (notice: Notice) => boolean) => {
    all = all.filter(test);
    return Promise.resolve();
  };
  const of = (userId: string) => all.filter((notice) => notice.userId === userId);
  return {
    add(notices) {
      for (const next of notices) {
        if (all.some(({ board, userId, message }) => board === next.board && userId === next.userId && message === next.message)) continue;
        all.unshift(next);
        const last = of(next.userId)[MAX_NOTICES];
        if (last) all = all.filter((notice) => notice !== last);
      }
      return Promise.resolve();
    },
    list: (userId) => Promise.resolve(of(userId)),
    clear: (userId, board, thread) => keep((notice) => notice.userId !== userId || (board !== undefined && notice.board !== board) || (thread !== undefined && notice.thread !== thread)),
    drop: (board, messages) => keep((notice) => notice.board !== board || !messages.includes(notice.message)),
    expire: (before) => keep(({ createdAt }) => createdAt >= before),
  };
}

/** Whom a message reaches, and why. The writer never hears of their own words. */
export function reached(thread: Thread, message: Message): Map<string, Notice["kind"]> {
  const before = thread.messages.slice(0, thread.messages.findIndex(({ id }) => id === message.id));
  const people = new Map<string, Notice["kind"]>(before.map(({ author }) => [author.id, "answer"]));
  for (const { id } of message.to ?? []) people.set(id, "mention");
  people.delete(message.author.id);
  return people;
}

/** Cuts the words of a comment, and never inside a pair of UTF-16 units. */
const shortWords = (text: string): string => (text.length > MAX_NOTICE_WORDS ? `${text.slice(0, MAX_NOTICE_WORDS - 1).replace(/[\uD800-\uDBFF]$/, "")}…` : text);

export interface NoticeWatch {
  /** Starts to watch the comments of a board. What it holds now is known. */
  follow(document: Y.Doc): void;
  /** Runs after each change, with the person or agent who made it. */
  changed(board: string, document: Y.Doc, sender: ConnectionUser | undefined): void;
  /** Settles once every notice so far is written. */
  idle(): Promise<void>;
}

const threadsByMessage = (document: Y.Doc) => new Map(listThreads(document).flatMap((thread) => thread.messages.map((message) => [message.id, { thread, message }] as const)));

/** Writes a notice for each member whom a new comment names or answers (ADR-0137). */
export function createNoticeWatch({ store, members, logger }: { store: NoticeStore; members: MembershipStore; logger: Logger }): NoticeWatch {
  const watched = new WeakMap<Y.Doc, { known: ReadonlySet<string>; touched: boolean }>();
  let work = Promise.resolve();
  const later = (run: () => Promise<void>) => {
    work = work.then(run).catch((err: unknown) => logger.error({ reason: err instanceof Error ? err.message : "unknown" }, "notices not written"));
  };
  return {
    follow(document) {
      const state = { known: new Set(threadsByMessage(document).keys()), touched: false };
      watched.set(document, state);
      document.getMap(COMMENTS_ROOT).observeDeep(() => void (state.touched = true));
    },
    changed(board, document, sender) {
      const state = watched.get(document);
      if (!state?.touched) return;
      const now = threadsByMessage(document);
      const gone = [...state.known].filter((id) => !now.has(id));
      const added = [...now].filter(([id]) => !state.known.has(id)).map(([, found]) => found);
      watched.set(document, Object.assign(state, { known: new Set(now.keys()), touched: false }));
      if (gone.length) later(() => store.drop(board, gone));
      // The message says who wrote it, but only the connection proves it.
      const own = added.filter(({ message }) => message.author.id === sender?.userId).sort((a, b) => a.message.at - b.message.at);
      const reach = own.slice(-MAX_MESSAGES_PER_CHANGE).flatMap(({ thread, message }) => {
        const people = reached(thread, message);
        return people.size ? [{ thread, message, people }] : [];
      });
      if (!sender || reach.length === 0) return;
      const createdAt = new Date();
      later(async () => {
        const allowed = new Set((await members.list(board)).map(({ userId }) => userId));
        const notices = reach.flatMap(({ thread, message, people }) =>
          [...people].flatMap(([userId, kind]): Notice[] => (allowed.has(userId) ? [{ board, userId, message: message.id, thread: thread.id, kind, author: memberName(sender.name), words: shortWords(message.text), createdAt }] : [])),
        );
        if (notices.length) await store.add(notices);
      });
    },
    idle: () => work,
  };
}
