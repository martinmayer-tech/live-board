import { createHash } from "node:crypto";

/** Largest picture that the server stores. The page makes a larger one smaller first. */
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
/** All the pictures of one board together. */
export const MAX_BOARD_PICTURE_BYTES = 200 * 1024 * 1024;

export interface Picture {
  type: string;
  bytes: Buffer;
}

/** Holds the pictures of each board, apart from the board document and its limit of 4 MiB (ADR-0120). */
export interface PictureStore {
  /** Adds a picture. The same picture twice is one. Returns false for a full board. */
  add(board: string, id: string, picture: Picture): Promise<boolean>;
  get(board: string, id: string): Promise<Picture | null>;
}

const text = (bytes: Buffer, from: number, to: number) => bytes.toString("latin1", from, to);

/** The type that the first bytes show. The caller's own word for it counts for nothing. */
export function pictureType(bytes: Buffer): string | undefined {
  if (text(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (text(bytes, 0, 3) === "\xff\xd8\xff") return "image/jpeg";
  if (/^GIF8[79]a$/.test(text(bytes, 0, 6))) return "image/gif";
  if (text(bytes, 0, 4) === "RIFF" && text(bytes, 8, 12) === "WEBP") return "image/webp";
  return undefined;
}

/** A picture's id is the hash of its bytes, so it never changes under a page that shows it. */
export function pictureId(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("base64url");
}

export function createMemoryPictures(maxBoardBytes = MAX_BOARD_PICTURE_BYTES): PictureStore {
  const boards = new Map<string, Map<string, Picture>>();
  return {
    add(board, id, picture) {
      const pictures = boards.get(board) ?? new Map<string, Picture>();
      if (pictures.has(id)) return Promise.resolve(true);
      const used = [...pictures.values()].reduce((sum, { bytes }) => sum + bytes.length, 0);
      if (used + picture.bytes.length > maxBoardBytes) return Promise.resolve(false);
      boards.set(board, pictures.set(id, picture));
      return Promise.resolve(true);
    },
    get: (board, id) => Promise.resolve(boards.get(board)?.get(id) ?? null),
  };
}
