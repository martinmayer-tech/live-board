import { COMMENTS_ROOT, deleteMessage, deleteThread, listThreads, placeOf, reply, resolveThread, startThread, type Author, type BoardItem, type Pin, type Thread } from "board-model";
import type * as Y from "yjs";
import { Store } from "./board-state.ts";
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
}

/** The comments of a board, as this person sees them (ADR-0119). */
export class BoardComments {
  readonly state: Store<CommentsView>;
  private readonly read = () => {
    const threads = listThreads(this.doc);
    const { open } = this.state.get();
    this.state.set({ threads, open: threads.some((thread) => thread.id === open) ? open : "" });
  };

  constructor(
    private readonly doc: Y.Doc,
    readonly me: Author,
  ) {
    this.state = new Store<CommentsView>({ threads: listThreads(doc), open: "", draft: null, listOpen: false, all: false });
    doc.getMap(COMMENTS_ROOT).observeDeep(this.read);
  }

  destroy(): void {
    this.doc.getMap(COMMENTS_ROOT).unobserveDeep(this.read);
  }

  /** Opens a place for a new thread. On an object, the thread then moves with it. */
  readonly begin = (at: Point, item: BoardItem | undefined): void => {
    const draft = item && isBox(item) ? { x: at.x - item.x, y: at.y - item.y, on: item.id } : { ...at, on: "" };
    this.state.set({ draft, open: "" });
  };

  open(id: string): void {
    this.state.set({ open: id, draft: null });
  }

  close(): void {
    this.state.set({ open: "", draft: null });
  }

  showList(listOpen: boolean): void {
    this.state.set({ listOpen });
  }

  showAll(all: boolean): void {
    this.state.set({ all });
  }

  /** Sends the words of a draft or an answer. Returns false when there is nothing to send. */
  send(text: string, now = Date.now()): boolean {
    const { draft, open } = this.state.get();
    if (!draft) return open !== "" && reply(this.doc, open, this.me, text, now);
    const id = startThread(this.doc, draft, this.me, text, now);
    if (id) this.open(id);
    return id !== "";
  }

  resolve(id: string, resolved: boolean): void {
    resolveThread(this.doc, id, resolved);
    if (resolved) this.close();
  }

  removeMessage(id: string, message: string): void {
    deleteMessage(this.doc, id, message);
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
