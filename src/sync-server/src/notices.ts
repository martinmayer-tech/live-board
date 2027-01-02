import { COMMENTS_ROOT, ELEMENTS_ROOT, NOTES_ROOT, isPrivate, listThreads, readItem, readSession, wordsOf, type Message, type Thread } from "board-model";
import type { Logger } from "pino";
import * as Y from "yjs";
import type { ConnectionUser } from "./auth.ts";
import { memberName, type MembershipStore } from "./membership.ts";

/** The most notices that one person has. A new one pushes out the oldest. */
export const MAX_NOTICES = 100;
/** A notice that nobody read goes after this time. */
export const NOTICE_MS = 30 * 86_400_000;
export const MAX_NOTICE_WORDS = 200;
/** One change can carry many messages, such as those of a long time without a network. The newest count. */
const MAX_MESSAGES_PER_CHANGE = 20;

/** Something that one person hasn't seen yet: a comment (ADR-0137), or an object that calls them (ADR-0148). */
export interface Notice {
  board: string;
  userId: string;
  message: string;
  /** The thread of the comment. An object that calls a person stands here and in `message`. */
  thread: string;
  /**
   * The message names the person, follows one of theirs in a thread, or stands on a board that they follow.
   * An object names them in its text, or it is a card that they got.
   */
  kind: "mention" | "answer" | "follow" | "object" | "card";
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

/** The people who hear of each comment on a board (ADR-0148). */
export interface FollowerStore {
  of(board: string): Promise<string[]>;
  has(board: string, userId: string): Promise<boolean>;
  set(board: string, userId: string, on: boolean): Promise<void>;
}

export function createMemoryFollowers(): FollowerStore {
  const boards = new Map<string, Set<string>>();
  const at = (board: string) => boards.get(board) ?? new Set<string>();
  return {
    of: (board) => Promise.resolve([...at(board)]),
    has: (board, userId) => Promise.resolve(at(board).has(userId)),
    set(board, userId, on) {
      const people = at(board);
      if (on) people.add(userId);
      else people.delete(userId);
      boards.set(board, people);
      return Promise.resolve();
    },
  };
}

/** Whom an object calls: the accounts in its text, and the name on a card. */
interface Call {
  named: string;
  person: string;
}

const NO_CALL: Call = { named: "", person: "" };
const ITEM_ROOTS = [NOTES_ROOT, ELEMENTS_ROOT];
const textOf = (value: unknown): string => (typeof value === "string" ? value : "");

function callOf(document: Y.Doc, id: string): Call {
  const map = ITEM_ROOTS.map((root) => document.getMap(root).get(id)).find((found) => found instanceof Y.Map);
  return map ? { named: textOf(map.get("named")), person: textOf(map.get("person")) } : NO_CALL;
}

/** Keeps the last call of each object, so that an undo of a delete calls nobody again. */
class Calls {
  private readonly known = new Map<string, Call>();
  private readonly touched = new Set<string>();
  /** Objects of private writing, with the people who changed them. Their words stay private until the round ends. */
  private readonly waiting = new Map<string, ConnectionUser>();

  private readonly document: Y.Doc;

  constructor(document: Y.Doc) {
    this.document = document;
    for (const root of ITEM_ROOTS) {
      const items = document.getMap(root);
      for (const id of items.keys()) this.keep(id, callOf(document, id));
      items.observeDeep((events) => {
        for (const event of events) {
          if (!(event instanceof Y.YMapEvent)) continue;
          const keys = event.keysChanged as Set<string>;
          if (event.path.length === 0) for (const id of keys) this.touched.add(id);
          else if (event.path.length === 1 && (keys.has("named") || keys.has("person"))) this.touched.add(String(event.path[0]));
        }
      });
    }
  }

  private keep(id: string, call: Call): void {
    if (call.named || call.person || this.known.has(id)) this.known.set(id, call);
  }

  /** The new calls since the last time, and the objects that went. */
  take(sender: ConnectionUser | undefined): { gone: string[]; fresh: { id: string; words: string; ids: string[]; person: string; sender: ConnectionUser }[] } {
    const { document, touched, waiting } = this;
    if (touched.size === 0 && waiting.size === 0) return { gone: [], fresh: [] };
    const { round } = readSession(document);
    const due = new Map(round === "" ? waiting : []);
    for (const id of touched) if (sender) due.set(id, sender);
    const gone: string[] = [];
    for (const id of touched) {
      if (!ITEM_ROOTS.some((root) => document.getMap(root).has(id)) && this.known.has(id)) gone.push(id);
      // The server itself calls nobody.
      else if (!sender) this.keep(id, callOf(document, id));
    }
    touched.clear();
    if (round === "") waiting.clear();
    const fresh = [...due].flatMap(([id, from]) => {
      const item = readItem(document, id);
      if (!item) return [];
      if (isPrivate(item, round, "")) {
        waiting.set(id, from);
        return [];
      }
      const before = this.known.get(id) ?? NO_CALL;
      const now = callOf(document, id);
      this.keep(id, now);
      const old = new Set(before.named.split(" "));
      const ids = item.named.split(" ").filter((userId) => userId && !old.has(userId));
      const person = item.kind === "card" && item.person !== before.person ? item.person : "";
      return ids.length || person ? [{ id, words: wordsOf(item), ids, person, sender: from }] : [];
    });
    return { gone, fresh: fresh.slice(-MAX_MESSAGES_PER_CHANGE) };
  }
}

export interface NoticeWatch {
  /** Starts to watch the comments of a board. What it holds now is known. */
  follow(document: Y.Doc): void;
  /** Runs after each change, with the person or agent who made it. */
  changed(board: string, document: Y.Doc, sender: ConnectionUser | undefined): void;
  /** Settles once every notice so far is written. */
  idle(): Promise<void>;
}

const threadsByMessage = (document: Y.Doc) => new Map(listThreads(document).flatMap((thread) => thread.messages.map((message) => [message.id, { thread, message }] as const)));

interface WatchOptions {
  store: NoticeStore;
  members: MembershipStore;
  followers: FollowerStore;
  logger: Logger;
}

/** Writes a notice for each member whom a new comment names or answers (ADR-0137), or whom an object calls (ADR-0148). */
export function createNoticeWatch({ store, members, followers, logger }: WatchOptions): NoticeWatch {
  const watched = new WeakMap<Y.Doc, { known: ReadonlySet<string>; touched: boolean; calls: Calls }>();
  let work = Promise.resolve();
  const later = (run: () => Promise<void>) => {
    work = work.then(run).catch((err: unknown) => logger.error({ reason: err instanceof Error ? err.message : "unknown" }, "notices not written"));
  };
  const callPeople = (board: string, document: Y.Doc, calls: Calls, sender: ConnectionUser | undefined) => {
    const { gone, fresh } = calls.take(sender);
    if (gone.length) later(() => store.drop(board, gone));
    if (fresh.length === 0) return;
    const createdAt = new Date();
    later(async () => {
      const people = await members.list(board);
      const notices = fresh.flatMap(({ id, words, ids, person, sender: from }) => {
        // A card holds a name and no account. A name that two people share calls neither.
        const same = person ? people.filter(({ name }) => name === person) : [];
        const called = new Map<string, Notice["kind"]>(same.length === 1 ? same.map(({ userId }) => [userId, "card"]) : []);
        for (const userId of ids) if (people.some((member) => member.userId === userId)) called.set(userId, "object");
        called.delete(from.userId);
        return [...called].map(([userId, kind]): Notice => ({ board, userId, message: id, thread: id, kind, author: memberName(from.name), words: shortWords(words.trim()), createdAt }));
      });
      if (notices.length) await store.add(notices);
    });
  };
  return {
    follow(document) {
      const state = { known: new Set(threadsByMessage(document).keys()), touched: false, calls: new Calls(document) };
      watched.set(document, state);
      document.getMap(COMMENTS_ROOT).observeDeep(() => void (state.touched = true));
    },
    changed(board, document, sender) {
      const state = watched.get(document);
      if (!state) return;
      callPeople(board, document, state.calls, sender);
      if (!state.touched) return;
      const now = threadsByMessage(document);
      const gone = [...state.known].filter((id) => !now.has(id));
      const added = [...now].filter(([id]) => !state.known.has(id)).map(([, found]) => found);
      watched.set(document, Object.assign(state, { known: new Set(now.keys()), touched: false }));
      if (gone.length) later(() => store.drop(board, gone));
      // The message says who wrote it, but only the connection proves it.
      const own = added.filter(({ message }) => message.author.id === sender?.userId).sort((a, b) => a.message.at - b.message.at);
      const reach = own.slice(-MAX_MESSAGES_PER_CHANGE).map(({ thread, message }) => ({ thread, message, people: reached(thread, message) }));
      if (!sender || reach.length === 0) return;
      const createdAt = new Date();
      later(async () => {
        const allowed = new Set((await members.list(board)).map(({ userId }) => userId));
        const following = (await followers.of(board)).filter((userId) => userId !== sender.userId).map((userId) => [userId, "follow"] as const);
        const notices = reach.flatMap(({ thread, message, people }) =>
          [...new Map<string, Notice["kind"]>([...following, ...people])].flatMap(([userId, kind]): Notice[] => (allowed.has(userId) ? [{ board, userId, message: message.id, thread: thread.id, kind, author: memberName(sender.name), words: shortWords(message.text), createdAt }] : [])),
        );
        if (notices.length) await store.add(notices);
      });
    },
    idle: () => work,
  };
}
