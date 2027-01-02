/** The largest video or sound file (ADR-0153). */
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
/** All the media files of one board together. */
export const MAX_BOARD_MEDIA_BYTES = 500 * 1024 * 1024;
/** Every part but the last has this size, so no request holds a whole file. */
export const MEDIA_PART_BYTES = 2 * 1024 * 1024;
/** A file whose parts didn't all come by then goes. */
export const MEDIA_WAIT_MS = 24 * 60 * 60 * 1000;

export interface MediaFacts {
  size: number;
  type: string;
}
/** What came of a part. `wrong` means that the file has no such part, or that it came before. */
export type PartAnswer = "more" | "done" | "wrong" | "not-found";

/** Holds the video and sound files of each board in parts, apart from the board document. `sync-server` alone reads and writes them. */
export interface MediaStore {
  /** Makes room for a file. `taken` means that the board has the id. */
  begin(board: string, id: string, size: number, authorId: string): Promise<"begun" | "full" | "taken">;
  /** Adds one part. Only the person who began the file does that. The first part brings the type. */
  addPart(board: string, id: string, part: number, authorId: string, bytes: Buffer, type: string | undefined): Promise<PartAnswer>;
  /** What a whole file is. Nothing for a file that misses parts. */
  facts(board: string, id: string): Promise<MediaFacts | null>;
  part(board: string, id: string, part: number): Promise<Buffer | null>;
  /** Drops a file that isn't whole. Only the person who began it does that. */
  cancel(board: string, id: string, authorId: string): Promise<boolean>;
  /** Drops the files that began before a moment and aren't whole. Returns how many. */
  sweep(before: Date): Promise<number>;
}

export const partsOf = (size: number): number => Math.ceil(size / MEDIA_PART_BYTES);
/** The bytes that a part must have, or 0 for a part that the file doesn't have. */
export const partSize = (size: number, part: number): number => Math.max(0, Math.min(MEDIA_PART_BYTES, size - part * MEDIA_PART_BYTES));

/** The type that the first bytes show. The caller's own word for it counts for nothing. */
export function mediaType(bytes: Buffer): string | undefined {
  const text = (from: number, to: number) => bytes.toString("latin1", from, to);
  if (text(4, 8) === "ftyp") return text(8, 11) === "M4A" ? "audio/mp4" : "video/mp4";
  if (text(0, 4) === "\x1aE\xdf\xa3") return "video/webm";
  if (text(0, 4) === "OggS") return "audio/ogg";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WAVE") return "audio/wav";
  if (text(0, 4) === "fLaC") return "audio/flac";
  // An MP3 starts with its tags, or with the sign of a frame of layer 3.
  if (text(0, 3) === "ID3" || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe6) === 0xe2)) return "audio/mpeg";
  return undefined;
}

interface Kept extends MediaFacts {
  authorId: string;
  at: number;
  parts: Map<number, Buffer>;
}

export function createMemoryMedia(maxBoardBytes = MAX_BOARD_MEDIA_BYTES): MediaStore {
  const boards = new Map<string, Map<string, Kept>>();
  const find = (board: string, id: string) => boards.get(board)?.get(id);
  const isWhole = ({ size, parts }: Kept) => parts.size === partsOf(size);
  return {
    begin(board, id, size, authorId) {
      const files = boards.get(board) ?? new Map<string, Kept>();
      if (files.has(id)) return Promise.resolve("taken");
      if ([...files.values()].reduce((sum, file) => sum + file.size, size) > maxBoardBytes) return Promise.resolve("full");
      boards.set(board, files.set(id, { size, authorId, type: "", at: Date.now(), parts: new Map() }));
      return Promise.resolve("begun");
    },
    addPart(board, id, part, authorId, bytes, type) {
      const file = find(board, id);
      if (!file || file.authorId !== authorId) return Promise.resolve("not-found");
      if (bytes.length === 0 || bytes.length !== partSize(file.size, part) || file.parts.has(part)) return Promise.resolve("wrong");
      file.parts.set(part, bytes);
      if (type) file.type = type;
      return Promise.resolve(isWhole(file) ? "done" : "more");
    },
    facts(board, id) {
      const file = find(board, id);
      return Promise.resolve(file && isWhole(file) ? { size: file.size, type: file.type } : null);
    },
    part(board, id, part) {
      const file = find(board, id);
      return Promise.resolve((file && isWhole(file) && file.parts.get(part)) || null);
    },
    cancel(board, id, authorId) {
      const file = find(board, id);
      return Promise.resolve(Boolean(file && file.authorId === authorId && !isWhole(file) && boards.get(board)?.delete(id)));
    },
    sweep(before) {
      let count = 0;
      for (const files of boards.values()) for (const [id, file] of files) if (!isWhole(file) && file.at < before.getTime() && files.delete(id)) count++;
      return Promise.resolve(count);
    },
  };
}
