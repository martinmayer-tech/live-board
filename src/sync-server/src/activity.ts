import { ELEMENTS_ROOT, NOTES_ROOT } from "board-model";
import { randomUUID } from "node:crypto";
import * as Y from "yjs";
import type { ConnectionUser } from "./auth.ts";
import { memberName } from "./membership.ts";

/** A rest this long ends a stretch of work, and so does this much work in one go. */
const REST_MS = 10 * 60_000;
const LONGEST_MS = 60 * 60_000;
/** The list goes back this far. */
export const ACTIVITY_MS = 90 * 86_400_000;
export const MAX_ACTIVITY = 200;
/** The objects that one row can show again. The counts go on past it. */
const MAX_ITEMS = 100;

/** The work of one person on a board in one stretch of time. It holds no content (ADR-0148). */
export interface Stretch {
  id: string;
  board: string;
  userId: string;
  name: string;
  added: number;
  changed: number;
  deleted: number;
  /** The last objects that the person added or changed. */
  items: string[];
  startedAt: Date;
  endedAt: Date;
}

export interface ActivityStore {
  /** Writes each stretch, in place of its last state. */
  keep(stretches: readonly Stretch[]): Promise<void>;
  /** The newest first. */
  list(board: string): Promise<Stretch[]>;
  expire(before: Date): Promise<void>;
}

const newestFirst = (a: Stretch, b: Stretch): number => b.endedAt.getTime() - a.endedAt.getTime();

export function createMemoryActivity(): ActivityStore {
  const all = new Map<string, Stretch>();
  return {
    keep(stretches) {
      for (const stretch of stretches) all.set(stretch.id, stretch);
      return Promise.resolve();
    },
    list: (board) => Promise.resolve([...all.values()].filter((stretch) => stretch.board === board && stretch.added + stretch.changed + stretch.deleted > 0).sort(newestFirst).slice(0, MAX_ACTIVITY)),
    expire(before) {
      for (const [id, { endedAt }] of all) if (endedAt < before) all.delete(id);
      return Promise.resolve();
    },
  };
}

type Deed = "added" | "changed" | "deleted";

interface Open {
  id: string;
  userId: string;
  name: string;
  startedAt: number;
  endedAt: number;
  deeds: Map<string, Deed>;
  /** False once the store holds this state. */
  fresh: boolean;
}

/** What an object went through in one stretch. An object that came and went leaves no trace. */
function joined(before: Deed | undefined, next: Deed): Deed | undefined {
  if (before === "added") return next === "deleted" ? undefined : "added";
  // Undo brings a deleted object back.
  return before === "deleted" && next === "added" ? "changed" : next;
}

function summaryOf(board: string, { id, userId, name, deeds, startedAt, endedAt }: Open): Stretch {
  const count = (deed: Deed) => [...deeds.values()].filter((each) => each === deed).length;
  const items = [...deeds].filter(([, deed]) => deed !== "deleted").map(([item]) => item).slice(-MAX_ITEMS);
  return { id, board, userId, name, added: count("added"), changed: count("changed"), deleted: count("deleted"), items, startedAt: new Date(startedAt), endedAt: new Date(endedAt) };
}

export interface ActivityWatch {
  follow(document: Y.Doc): void;
  /** Runs after each change, with the person or agent who made it. */
  changed(document: Y.Doc, sender: ConnectionUser | undefined, now?: number): void;
  /** The stretches that the store doesn't hold yet. */
  take(board: string, document: Y.Doc): Stretch[];
}

/** Counts who adds, changes, and deletes objects (ADR-0148). */
export function createActivityWatch(): ActivityWatch {
  const watched = new WeakMap<Y.Doc, { deeds: Map<string, Deed>; open: Map<string, Open>; done: Open[] }>();
  return {
    follow(document) {
      const deeds = new Map<string, Deed>();
      watched.set(document, { deeds, open: new Map(), done: [] });
      for (const root of [NOTES_ROOT, ELEMENTS_ROOT]) {
        document.getMap(root).observeDeep((events) => {
          for (const event of events) {
            const [id] = event.path;
            if (id !== undefined) {
              if (!deeds.has(String(id))) deeds.set(String(id), "changed");
              continue;
            }
            for (const [key, { action }] of event.changes.keys) deeds.set(key, action === "add" ? "added" : action === "delete" ? "deleted" : "changed");
          }
        });
      }
    },
    changed(document, sender, now = Date.now()) {
      const state = watched.get(document);
      if (!state || state.deeds.size === 0) return;
      const { deeds, open, done } = state;
      let mine = sender && open.get(sender.userId);
      if (sender) {
        if (mine && (now - mine.endedAt > REST_MS || now - mine.startedAt > LONGEST_MS)) {
          if (mine.fresh) done.push(mine);
          mine = undefined;
        }
        mine ??= { id: randomUUID(), userId: sender.userId, name: memberName(sender.name), startedAt: now, endedAt: now, deeds: new Map(), fresh: true };
        open.set(sender.userId, mine);
        for (const [id, deed] of deeds) {
          const next = joined(mine.deeds.get(id), deed);
          // The latest object stands last.
          mine.deeds.delete(id);
          if (next) mine.deeds.set(id, next);
        }
        mine.endedAt = now;
        mine.fresh = true;
      }
      deeds.clear();
    },
    take(board, document) {
      const state = watched.get(document);
      if (!state) return [];
      const all = [...state.done.splice(0), ...[...state.open.values()].filter(({ fresh }) => fresh)];
      for (const stretch of all) stretch.fresh = false;
      return all.map((stretch) => summaryOf(board, stretch));
    },
  };
}
