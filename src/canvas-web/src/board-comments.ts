import { COMMENTS_ROOT, ELEMENTS_ROOT, NOTES_ROOT, deleteMessage, deleteThread, listThreads, placeOf, reply, resolveThread, startThread, type Author, type BoardItem, type Pin, type Thread } from "board-model";
import * as Y from "yjs";
import { Store } from "./board-state.ts";
import { isCall, type Notice, type NoticeClient } from "./board-notices.ts";
import { namedIn } from "./mentions.ts";
import type { ThreadClient } from "./thread-client.ts";
import type { Point } from "./camera.ts";
import { isBox } from "./item-shape.ts";

export interface CommentsView {
  threads: readonly Thread[];
  /** The id of the open thread, or `""`. */
  open: string;
  /** The place of a thread that waits for its first words. */
  draft: Pin | null;
  listOpen: boolean;
  /** True while resolved threads show as well. */
  all: boolean;
  /** True when the server writes the comments, for a person who can't change the board. */
  through: boolean;
  /** True after the server didn't take the last words. */
  failed: boolean;
  /** The threads with words that name or answer this person, and that they haven't opened since. */
  fresh: ReadonlySet<string>;
  /** The objects that call this person, and that they haven't seen since (ADR-0148). */
  calls: readonly Notice[];
  /** Whether the person hears of each comment here. Null until the server says so. */
  follows: boolean | null;
}

/** What comments need from the server. Without a sign-in, nobody has a name to call. */
export interface CommentLinks {
  board: string;
  notices: NoticeClient;
  /** The members of the board. */
  people(): Promise<Author[]>;
}

/** The server writes a notice after it gets the message, so a read thread clears a little later. */
const CLEAR_AFTER_MS = 1500;
const NOBODY: ReadonlySet<string> = new Set();

/** True for a message that names the person, or follows one of theirs. */
function isFor(thread: Thread, message: Thread["messages"][number], me: Author): boolean {
  if (message.author.id === me.id) return false;
  return (message.to ?? []).some(({ id }) => id === me.id) || thread.messages.slice(0, thread.messages.indexOf(message)).some(({ author }) => author.id === me.id);
}

/** The comments of a board, as this person sees them (ADR-0119). */
export class BoardComments {
  readonly state: Store<CommentsView>;
  private readonly read = () => {
    const threads = listThreads(this.doc);
    const { open, fresh } = this.state.get();
    const all = threads.flatMap((thread) => thread.messages.map((message) => ({ thread, message })));
    // The first messages come with the board. The server knows which of them are new.
    const news = this.known && all.filter(({ thread, message }) => !this.known?.has(message.id) && isFor(thread, message, this.me)).map(({ thread }) => thread.id);
    if (this.known) this.known = new Set(all.map(({ message }) => message.id));
    this.state.set({ threads, open: threads.some((thread) => thread.id === open) ? open : "" });
    if (news?.length) this.mark([...fresh, ...news]);
    this.showWanted();
  };

  /** The objects that the person saw, until the server hears of it. */
  private readonly seen = new Set<string>();

  /** A name that someone else put on an object is news, and the server says for whom. */
  private readonly onItems = (events: Y.YEvent<Y.AbstractType<unknown>>[], { local }: Y.Transaction) => {
    if (!this.known || local || !this.links) return;
    const calls = events.some((event) => {
      if (!(event instanceof Y.YMapEvent)) return false;
      const maps: unknown[] = event.path.length ? [event.target] : [...(event.keysChanged as Set<string>)].map((id): unknown => event.target.get(id));
      if (event.path.length && !event.keysChanged.has("named") && !event.keysChanged.has("person")) return false;
      return maps.some((map) => map instanceof Y.Map && (String(map.get("named") ?? "").split(" ").includes(this.me.id) || map.get("person") === this.me.name));
    });
    if (calls) this.later(() => this.links?.notices.list().then((found) => this.takeCalls(found)));
  };

  private server: ThreadClient | null = null;
  private known: ReadonlySet<string> | undefined;
  private wanted: { thread: string; onFound: (thread: Thread) => void } | undefined;
  private people: Promise<Author[]> | undefined;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    private readonly doc: Y.Doc,
    readonly me: Author,
    private readonly links?: CommentLinks,
  ) {
    this.state = new Store<CommentsView>({ threads: listThreads(doc), open: "", draft: null, listOpen: false, all: false, through: false, failed: false, fresh: NOBODY, calls: [], follows: null });
    doc.getMap(COMMENTS_ROOT).observeDeep(this.read);
    for (const root of [NOTES_ROOT, ELEMENTS_ROOT]) doc.getMap(root).observeDeep(this.onItems);
  }

  destroy(): void {
    this.doc.getMap(COMMENTS_ROOT).unobserveDeep(this.read);
    for (const root of [NOTES_ROOT, ELEMENTS_ROOT]) this.doc.getMap(root).unobserveDeep(this.onItems);
    this.timers.forEach(clearTimeout);
    this.wanted = undefined;
  }

  /** Sends the next comments to the server, or writes them on the board again with null (ADR-0143). */
  writeThrough(server: ThreadClient | null): void {
    this.server = server;
    this.state.set({ through: server !== null });
  }

  /** Runs once the board holds its comments. Later ones are new, and the server names the older ones. */
  async loadFresh(): Promise<void> {
    if (!this.links || this.known) return;
    this.known = new Set(listThreads(this.doc).flatMap((thread) => thread.messages.map(({ id }) => id)));
    const { board, notices } = this.links;
    // A mark on a pin isn't worth an error on the page.
    const found = await notices.list().catch(() => []);
    this.mark([...this.state.get().fresh, ...found.filter((notice) => notice.board === board && !isCall(notice)).map(({ thread }) => thread)]);
    this.takeCalls(found);
  }

  private takeCalls(found: readonly Notice[]): void {
    this.state.set({ calls: found.filter((notice) => notice.board === this.links?.board && isCall(notice) && !this.seen.has(notice.thread)) });
  }

  /** The person saw the object that calls them. */
  readCall(id: string): void {
    const { calls } = this.state.get();
    this.state.set({ calls: calls.filter(({ thread }) => thread !== id) });
    // The notice can arrive after the object, so the server hears of it a little later.
    this.seen.add(id);
    this.clearLater(id);
  }

  /** Asks whether the person follows the board. */
  async loadFollows(): Promise<void> {
    if (!this.links || this.state.get().follows !== null) return;
    const follows = await this.links.notices.follows(this.links.board).catch(() => null);
    this.state.set({ follows });
  }

  async follow(on: boolean): Promise<void> {
    if (!this.links) return;
    this.state.set({ follows: on });
    await this.links.notices.follow(this.links.board, on).catch(() => this.state.set({ follows: !on }));
  }

  /** Marks threads as new. The open one counts as read. */
  private mark(ids: readonly string[]): void {
    const { open } = this.state.get();
    this.state.set({ fresh: new Set(ids.filter((id) => id !== open)) });
    if (ids.includes(open)) this.clearLater(open);
  }

  private clearLater(thread: string): void {
    const { links } = this;
    if (!links) return;
    this.later(async () => {
      await links.notices.clear(links.board, thread);
      this.seen.delete(thread);
    });
  }

  /** Runs a call once the server had time to write its notices. */
  private later(run: () => Promise<void> | undefined): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      void run()?.catch(() => undefined);
    }, CLEAR_AFTER_MS);
    this.timers.add(timer);
  }

  /** Opens a thread as soon as the board holds it. */
  want(thread: string, onFound: (thread: Thread) => void): void {
    this.wanted = { thread, onFound };
    this.showWanted();
  }

  private showWanted(): void {
    const { wanted } = this;
    const found = wanted && this.state.get().threads.find(({ id }) => id === wanted.thread);
    if (!found) return;
    this.wanted = undefined;
    wanted.onFound(found);
    this.open(found.id);
  }

  /** The members whom a message can name: everyone but the person. A failed call tries again next time. */
  readonly members = (): Promise<Author[]> => {
    this.people ??= (this.links?.people() ?? Promise.resolve([])).then((all) => all.filter(({ id }) => id !== this.me.id)).catch(() => {
      this.people = undefined;
      return [];
    });
    return this.people;
  };

  get canName(): boolean {
    return this.links !== undefined;
  }

  /** Opens a place for a new thread. On an object, the thread then moves with it. */
  readonly begin = (at: Point, item: BoardItem | undefined): void => {
    const draft = item && isBox(item) ? { x: at.x - item.x, y: at.y - item.y, on: item.id } : { ...at, on: "" };
    this.state.set({ draft, open: "", failed: false });
  };

  open(id: string): void {
    this.state.set({ open: id, draft: null, failed: false });
    if (!this.state.get().fresh.has(id)) return;
    this.mark([...this.state.get().fresh]);
  }

  close(): void {
    this.state.set({ open: "", draft: null, failed: false });
  }

  showList(listOpen: boolean): void {
    this.state.set({ listOpen });
    if (listOpen) void this.loadFollows();
  }

  showAll(all: boolean): void {
    this.state.set({ all });
  }

  /** Sends the words of a draft or an answer. Returns false when there is nothing to send. */
  send(text: string, now = Date.now(), chosen: readonly Author[] = []): boolean | Promise<boolean> {
    const to = namedIn(text, chosen);
    const { draft, open } = this.state.get();
    if (this.server) return text.trim() !== "" && this.attempt(draft ? this.server.start(draft, text, to).then((id) => this.want(id, () => undefined)) : this.server.answer(open, text, to));
    if (!draft) return open !== "" && reply(this.doc, open, this.me, text, now, to);
    const id = startThread(this.doc, draft, this.me, text, now, to);
    if (id) this.open(id);
    return id !== "";
  }

  /** Waits for the server. The words stay in the field when it didn't take them. */
  private attempt(work: Promise<void>): Promise<boolean> {
    return work.then(() => true, () => false).then((done) => {
      this.state.set({ failed: !done });
      return done;
    });
  }

  resolve(id: string, resolved: boolean): void {
    if (this.server) void this.attempt(this.server.resolve(id, resolved));
    else resolveThread(this.doc, id, resolved);
    if (resolved) this.close();
  }

  removeMessage(id: string, message: string): void {
    if (this.server) void this.attempt(this.server.remove(id, message));
    else deleteMessage(this.doc, id, message);
  }

  remove(id: string): void {
    deleteThread(this.doc, id);
  }
}

/** The threads that show on the board, with their places. An open thread shows even when it is resolved. */
export function pinned(threads: readonly Thread[], items: readonly BoardItem[], all: boolean, open: string): { thread: Thread; at: Point }[] {
  const places = new Map(items.map((item) => [item.id, item]));
  return threads.flatMap((thread) => {
    const at = placeOf(thread, places);
    return at && (all || !thread.resolved || thread.id === open) ? [{ thread, at }] : [];
  });
}

const MINUTE = 60_000;

/** How long ago something happened, in a few words. */
export function whenText(at: number, now: number): string {
  const minutes = Math.floor((now - at) / MINUTE);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
