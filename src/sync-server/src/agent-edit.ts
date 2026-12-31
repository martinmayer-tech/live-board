import * as Y from "yjs";
import { RouteError } from "./http.ts";

/** How long a board keeps its working copy after the last agent edit (ADR-0129). */
const COPY_IDLE_MS = 30_000;

/** One working copy for each board that agents edit. */
export interface BoardCopies {
  /** The copy of a live board, which follows it. `onCopy` gets the size of the board when this call has to make one. */
  of(live: Y.Doc, onCopy?: (bytes: number) => void): Y.Doc;
  /** Forgets the copy of a board. The next edit makes a new one. */
  drop(live: Y.Doc): void;
  size(): number;
}

/**
 * Keeps a copy of each board that agents edit, so an edit costs its own size and not that of the board (ADR-0129).
 * The copy takes each update of the live board, and goes with the board or after a quiet time.
 */
export function createBoardCopies(idleMs = COPY_IDLE_MS): BoardCopies {
  const held = new Map<Y.Doc, { copy: Y.Doc; timer: ReturnType<typeof setTimeout>; follow: (update: Uint8Array) => void }>();
  const drop = (live: Y.Doc): void => {
    const entry = held.get(live);
    if (!entry) return;
    held.delete(live);
    clearTimeout(entry.timer);
    live.off("update", entry.follow);
    live.off("destroy", drop);
    entry.copy.destroy();
  };
  return {
    of(live, onCopy) {
      const known = held.get(live);
      if (known) {
        known.timer.refresh();
        return known.copy;
      }
      const state = Y.encodeStateAsUpdate(live);
      onCopy?.(state.byteLength);
      const copy = new Y.Doc();
      Y.applyUpdate(copy, state);
      const follow = (update: Uint8Array): void => Y.applyUpdate(copy, update);
      live.on("update", follow);
      live.on("destroy", drop);
      const timer = setTimeout(drop, idleMs, live);
      timer.unref();
      held.set(live, { copy, timer, follow });
      return copy;
    },
    drop,
    size: () => held.size,
  };
}

/** What an agent edit needs from the server around one board (ADR-0083). */
export interface AgentEditGuards {
  /** True while a history reset replaces the board. */
  isResetting: () => boolean;
  /** Runs before the copy. Throws once the owner's byte budget is spent (ADR-0096). */
  beforeCopy?: () => void;
  /** Gets the bytes that the edit costs: the board when it needs a new copy, and the update. */
  onCost?: (bytes: number) => void;
  /** Checks the size cap and, on a yes, counts the update into the board's estimate. */
  allowsSize: (document: Y.Doc, update: Uint8Array) => boolean;
  /** Runs the callback inside one transaction on the live board. */
  transact: (apply: (document: Y.Doc) => void) => Promise<void>;
  /** Runs when the size cap refuses the edit. */
  onTooLarge?: () => void;
}

/** Runs the change on the copy, and returns what it changed. Undefined means nothing. */
function changeCopy<T>(copy: Y.Doc, change: (copy: Y.Doc) => T): { result: T; update: Uint8Array | undefined } {
  const updates: Uint8Array[] = [];
  const collect = (update: Uint8Array): void => void updates.push(update);
  copy.on("update", collect);
  try {
    const result = change(copy);
    return { result, update: updates.length > 1 ? Y.mergeUpdates(updates) : updates[0] };
  } finally {
    copy.off("update", collect);
  }
}

/**
 * Applies an agent change to the live board, or throws a RouteError.
 * The change runs on a copy first, so the size cap can refuse it before it lands (ADR-0016).
 * Everything from the reset check to the write runs inside the synchronous transaction callback.
 * No reset and no other edit can start in between, so a 200 reply always means the edit is on the board.
 */
export async function applyAgentEdit<T>(copies: BoardCopies, change: (copy: Y.Doc) => T, guards: AgentEditGuards): Promise<T> {
  let done: { result: T } | undefined;
  await guards.transact((live) => {
    if (guards.isResetting()) throw new RouteError(409, "board-reset");
    guards.beforeCopy?.();
    const copy = copies.of(live, guards.onCost);
    try {
      const { result, update } = changeCopy(copy, change);
      if (update) {
        guards.onCost?.(update.byteLength);
        if (!guards.allowsSize(live, update)) {
          guards.onTooLarge?.();
          throw new RouteError(413, "board-too-large");
        }
        Y.applyUpdate(live, update);
      }
      done = { result };
    } catch (err) {
      // The copy may hold a part of the change that the board never gets.
      copies.drop(live);
      throw err;
    }
  });
  if (!done) throw new Error("the edit never ran");
  return done.result;
}
