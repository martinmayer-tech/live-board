import type { WalkTrack } from "board-model";

/** The walks that one board holds (ADR-0146). */
export const MAX_WALKS = 20;
/** The largest sound of a walk. Five minutes of a voice take about 2 MB. */
export const MAX_SOUND_BYTES = 8 * 1024 * 1024;

export interface WalkFacts {
  id: string;
  title: string;
  authorId: string;
  author: string;
  ms: number;
  hasSound: boolean;
  createdAt: Date;
}
export interface WalkSound {
  type: string;
  bytes: Buffer;
}

/** Recorded walks through each board. `sync-server` alone reads and writes them. */
export interface WalkStore {
  /** The walks of a board, the newest first. */
  list(board: string): Promise<WalkFacts[]>;
  /** Returns false for a board that holds no more. */
  add(board: string, walk: Omit<WalkFacts, "hasSound" | "createdAt">, track: WalkTrack): Promise<boolean>;
  track(board: string, id: string): Promise<unknown>;
  /** Gives a walk its sound once. Only its author does that. */
  setSound(board: string, id: string, authorId: string, sound: WalkSound): Promise<boolean>;
  sound(board: string, id: string): Promise<WalkSound | null>;
  /** Deletes a walk. With `authorId`, only one of this person. */
  remove(board: string, id: string, authorId?: string): Promise<boolean>;
}

/** The type that the first bytes show. The caller's own word for it counts for nothing. */
export function soundType(bytes: Buffer): string | undefined {
  const text = (from: number, to: number) => bytes.toString("latin1", from, to);
  if (text(0, 4) === "\x1aE\xdf\xa3") return "audio/webm";
  if (text(0, 4) === "OggS") return "audio/ogg";
  if (text(4, 8) === "ftyp") return "audio/mp4";
  return undefined;
}

interface Kept extends Omit<WalkFacts, "hasSound"> {
  track: WalkTrack;
  sound: WalkSound | null;
}

export function createMemoryWalks(): WalkStore {
  const boards = new Map<string, Map<string, Kept>>();
  const find = (board: string, id: string) => boards.get(board)?.get(id);
  return {
    list: (board) => Promise.resolve([...(boards.get(board)?.values() ?? [])].reverse().map(({ id, title, authorId, author, ms, createdAt, sound }) => ({ id, title, authorId, author, ms, createdAt, hasSound: sound !== null }))),
    add(board, walk, track) {
      const walks = boards.get(board) ?? new Map<string, Kept>();
      if (walks.size >= MAX_WALKS) return Promise.resolve(false);
      boards.set(board, walks.set(walk.id, { ...walk, track, sound: null, createdAt: new Date() }));
      return Promise.resolve(true);
    },
    track: (board, id) => Promise.resolve(find(board, id)?.track ?? null),
    setSound(board, id, authorId, sound) {
      const walk = find(board, id);
      if (!walk || walk.authorId !== authorId || walk.sound) return Promise.resolve(false);
      walk.sound = sound;
      return Promise.resolve(true);
    },
    sound: (board, id) => Promise.resolve(find(board, id)?.sound ?? null),
    remove(board, id, authorId) {
      const walk = find(board, id);
      if (!walk || (authorId !== undefined && walk.authorId !== authorId)) return Promise.resolve(false);
      return Promise.resolve(boards.get(board)?.delete(id) ?? false);
    },
  };
}
