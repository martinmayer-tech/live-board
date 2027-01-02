import { itemsFromJson, picturesOf, type BoardItem } from "board-model";
import { createApiCall, TokenApiError, type FetchFn } from "./agent-tokens.ts";
import { dataAddress, mediaBytes } from "./board-export.ts";
import { BoardMedia } from "./board-media.ts";
import { boardLabel, type BoardEntry } from "./board-list.ts";
import { NO_PICTURE } from "./board-pictures.ts";
import { openZip, ZipWriter } from "./unpack.ts";

/** One ZIP file with the boards of a person, each as a board file with its pictures (ADR-0152). */
export interface Backup {
  file: Blob;
  saved: number;
  /** The names of the boards that the server didn't give. */
  missing: string[];
}

export interface BackupOptions {
  /** How many boards are done. */
  onStep?: (done: number) => void;
  signal?: AbortSignal;
  /** Waits before another try. Tests wait for nothing. */
  rest?: (ms: number) => Promise<void>;
  fetchFn?: FetchFn;
}

const REST_MS = 10_000;
/** A busy server says so, and the page comes back. Together these waits last longer than a minute, which is the time of each limit. */
const TRIES = 9;
const BUSY = new Set(["too-many-requests", "unavailable", "http-502", "http-503", "http-504"]);
const MAX_BOARD_FILE = 500_000_000;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** A name that each system takes for a file. The number keeps two boards of one name apart. */
const fileName = (at: number, label: string) => `${String(at + 1).padStart(3, "0")} ${label.replace(/[\p{Cc}\\/:*?"<>|]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Board"}.json`;

/** Reads the boards one after the other, and packs them. It stops with an error once `signal` says so. */
export async function saveBackup(boards: readonly BoardEntry[], base: string, token: () => Promise<string>, { onStep, signal, rest = pause, fetchFn }: BackupOptions = {}): Promise<Backup> {
  const call = createApiCall(base, token, fetchFn);
  const read = async (path: string): Promise<Response> => {
    for (let attempt = 1; ; attempt++) {
      signal?.throwIfAborted();
      try {
        return await call(`/api/v1/boards/${path}`, "GET");
      } catch (error) {
        const busy = !(error instanceof TokenApiError) || BUSY.has(error.code);
        if (!busy || attempt === TRIES) throw error;
        await rest(REST_MS);
      }
    }
  };
  const zip = new ZipWriter();
  const missing: string[] = [];
  let saved = 0;
  for (const [at, board] of boards.entries()) {
    try {
      const contents = (await (await read(`${board.id}/file`)).json()) as { items: BoardItem[] };
      const ids = new Set(contents.items.flatMap(picturesOf).filter((id) => id !== NO_PICTURE));
      const pictures: Record<string, string> = {};
      for (const id of ids) {
        // A board file without one picture is better than none.
        const found = await read(`${board.id}/pictures/${id}`).catch(() => undefined);
        if (found) pictures[id] = await dataAddress(await found.blob());
      }
      const files = new BoardMedia("", () => Promise.resolve({}), (url) => read(`${board.id}${url}`));
      const { media } = await mediaBytes(contents.items, (id) => files.blobOf(id));
      await zip.add(fileName(at, boardLabel(board)), JSON.stringify({ ...contents, pictures, media }));
      saved++;
    } catch (error) {
      if (signal?.aborted) throw error;
      missing.push(boardLabel(board));
    }
    onStep?.(at + 1);
  }
  signal?.throwIfAborted();
  return { file: zip.finish(), saved, missing };
}

/** A board inside a backup. */
export interface KeptBoard {
  name: string;
  read: () => Promise<{ title: string; file: string } | undefined>;
}

const titleOf = (json: string, other: string): string => {
  const { title } = JSON.parse(json) as { title?: unknown };
  return typeof title === "string" && title ? title : other;
};

async function readKept(text: string | undefined, name: string): Promise<{ title: string; file: string } | undefined> {
  return text !== undefined && itemsFromJson(text) ? Promise.resolve({ title: titleOf(text, name), file: text }) : undefined;
}

/** The boards in a backup, or the one board of a board file. Undefined for any other file. */
export async function openBackup(file: File): Promise<KeptBoard[] | undefined> {
  const zip = await openZip(file);
  if (!zip) {
    const name = file.name.replace(/\.json$/i, "");
    const board = await readKept(await file.text(), name);
    return board && [{ name: board.title, read: () => Promise.resolve(board) }];
  }
  const boards = zip.names.filter((name) => /\.json$/i.test(name) && !name.startsWith("__MACOSX/"));
  return boards.length === 0 ? undefined : boards.map((path) => {
    const name = path.replace(/^.*\//, "").replace(/^\d{3,} /, "").replace(/\.json$/i, "");
    // Each board gets the whole room for itself.
    return { name, read: async () => readKept(await (await openZip(file, MAX_BOARD_FILE))?.read(path), name) };
  });
}
