import { BoardMedia } from "./board-media.ts";
import { boardIdOf } from "./board-name.ts";
import { Store } from "./board-state.ts";

/** Under the limit of the server, which is 5 MiB (ADR-0120). */
const MAX_BYTES = 5 * 1024 * 1024;
/** Longest side that the page keeps, in pixels. It is sharp on a large screen. */
export const MAX_SIDE = 2560;
const RETRIES_MS = [2_000, 10_000, 60_000];

/** The hash of no picture. The page shows an empty box for it, and asks for nothing. */
export const NO_PICTURE = "_".repeat(43);

export const PICTURE_ERRORS = {
  type: "This file isn't a picture that the board can show. Use PNG, JPEG, WebP, or GIF.",
  full: "This board has no room for more pictures.",
  other: "Some pictures didn't come along. Check that you can open the board that they are on.",
  save: "The picture didn't reach the server. Try again once the board connects.",
} as const;

/** The pictures of one board, as the page has them. */
export interface PicturesState {
  /** Grows with each picture that arrives, so a view knows to draw again. */
  loaded: number;
  busy: number;
  /** What went wrong last, in words for the person. */
  notice: string;
}

export interface PictureParts {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  decode: (blob: Blob) => Promise<ImageBitmap>;
  /** Draws a picture smaller, and writes it as a new file. */
  shrink: (bitmap: ImageBitmap, w: number, h: number) => Promise<Blob | null>;
  addressOf: (blob: Blob) => string;
  drop: (address: string) => void;
}

const browserParts: PictureParts = {
  fetch: (url, init) => fetch(url, init),
  decode: (blob) => createImageBitmap(blob),
  shrink: (bitmap, w, h) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, w, h);
    // A browser that can't write WebP writes PNG in its place.
    return new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
  },
  addressOf: (blob) => URL.createObjectURL(blob),
  drop: (address) => URL.revokeObjectURL(address),
};

/** For a shared computer: the browser writes no picture to its cache (ADR-0134). */
export const uncachedParts: PictureParts = { ...browserParts, fetch: (url, init) => fetch(url, { ...init, cache: "no-store" }) };

interface Loaded {
  bitmap: ImageBitmap;
  blob: Blob;
  address: string;
}

/** Fetches and adds the pictures of one board, each under the hash of its bytes (ADR-0120). */
export class BoardPictures {
  readonly state = new Store<PicturesState>({ loaded: 0, busy: 0, notice: "" });
  private readonly have = new Map<string, Loaded>();
  private readonly asked = new Set<string>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly base: string;
  /** The videos and sounds of the board. */
  readonly media: BoardMedia;
  private closed = false;

  constructor(
    apiBase: string,
    boardName: string,
    private readonly token?: () => Promise<string>,
    private readonly parts: PictureParts = browserParts,
  ) {
    const board = `${apiBase}/api/v1/boards/${boardIdOf(boardName)}`;
    this.base = `${board}/pictures`;
    this.media = new BoardMedia(board, () => this.headers(), (url, init) => this.parts.fetch(url, init));
  }

  destroy(): void {
    this.closed = true;
    this.media.destroy();
    for (const timer of this.timers) clearTimeout(timer);
    for (const { address, bitmap } of this.have.values()) {
      this.parts.drop(address);
      bitmap.close();
    }
    this.have.clear();
  }

  /** Says something about a file of the person. */
  tell(notice: string): void {
    this.state.set({ notice });
  }

  dismiss(): void {
    this.state.set({ notice: "" });
  }

  /** The picture, or undefined while it loads. The first call starts that. */
  readonly bitmapOf = (id: string): ImageBitmap | undefined => this.find(id)?.bitmap;
  readonly addressOf = (id: string): string | undefined => this.find(id)?.address;
  /** The bytes of a picture, which may never have been on the screen. Undefined when the server has none, or doesn't answer. */
  async blobOf(id: string): Promise<Blob | undefined> {
    if (!this.have.has(id) && id !== NO_PICTURE) await this.fetch(id).catch(() => undefined);
    return this.have.get(id)?.blob;
  }

  private find(id: string): Loaded | undefined {
    const found = this.have.get(id);
    if (!found && id !== NO_PICTURE && !this.asked.has(id)) {
      this.asked.add(id);
      void this.load(id, 0);
    }
    return found;
  }

  private async headers(): Promise<Record<string, string>> {
    return this.token ? { Authorization: `Bearer ${await this.token()}` } : {};
  }

  private async load(id: string, attempt: number): Promise<void> {
    try {
      await this.fetch(id);
    } catch {
      const wait = RETRIES_MS[attempt];
      if (wait === undefined || this.closed) return;
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        void this.load(id, attempt + 1);
      }, wait);
      this.timers.add(timer);
    }
  }

  private async fetch(id: string): Promise<void> {
    const response = await this.parts.fetch(`${this.base}/${id}`, { headers: await this.headers() });
    // Nobody added this picture to this board, so another try finds nothing either.
    if (response.status === 404) return;
    if (!response.ok) throw new Error(`picture ${response.status}`);
    const blob = await response.blob();
    this.keep(id, blob, await this.parts.decode(blob));
  }

  private keep(id: string, blob: Blob, bitmap: ImageBitmap): void {
    if (this.closed || this.have.has(id)) return bitmap.close();
    this.have.set(id, { bitmap, blob, address: this.parts.addressOf(blob) });
    this.state.set({ loaded: this.state.get().loaded + 1 });
  }

  /** Brings pictures along from another board that the person may open. The server keeps the bytes as they are, so each keeps its id. */
  async bring(from: string, ids: readonly string[]): Promise<void> {
    const source = `${this.base.slice(0, this.base.lastIndexOf("/boards/"))}/boards/${from}/pictures`;
    this.state.set({ busy: this.state.get().busy + 1, notice: "" });
    const one = async (id: string): Promise<boolean> => {
      if (this.have.has(id) || id === NO_PICTURE) return true;
      const found = await this.parts.fetch(`${source}/${id}`, { headers: await this.headers() });
      if (!found.ok) return false;
      const blob = await found.blob();
      const added = await this.parts.fetch(this.base, { method: "POST", headers: { ...(await this.headers()), "Content-Type": blob.type }, body: blob });
      if (!added.ok) return false;
      this.keep(id, blob, await this.parts.decode(blob));
      return true;
    };
    let missed = 0;
    // One after the other, since the server counts the requests of a person.
    for (const id of new Set(ids)) if (!(await one(id).catch(() => false))) missed++;
    this.state.set({ busy: this.state.get().busy - 1, ...(missed ? { notice: PICTURE_ERRORS.other } : {}) });
  }

  /** Adds a picture to the board, and returns its id and size. Undefined means that a notice says why not. */
  async add(file: Blob): Promise<{ id: string; w: number; h: number } | undefined> {
    this.state.set({ busy: this.state.get().busy + 1, notice: "" });
    const fail = (notice: string) => {
      this.state.set({ notice });
      return undefined;
    };
    try {
      let bitmap: ImageBitmap;
      try {
        bitmap = await this.parts.decode(file);
      } catch {
        return fail(PICTURE_ERRORS.type);
      }
      const { width, height } = bitmap;
      const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
      const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
      const blob = scale < 1 || file.size > MAX_BYTES ? await this.parts.shrink(bitmap, w, h) : file;
      if (!blob || blob.size > MAX_BYTES) return fail(PICTURE_ERRORS.type);
      const response = await this.parts.fetch(this.base, { method: "POST", headers: { ...(await this.headers()), "Content-Type": blob.type || "application/octet-stream" }, body: blob });
      if (response.status === 409) return fail(PICTURE_ERRORS.full);
      if (response.status === 415) return fail(PICTURE_ERRORS.type);
      if (!response.ok) return fail(PICTURE_ERRORS.save);
      const { id } = (await response.json()) as { id: string };
      this.asked.add(id);
      this.keep(id, blob, blob === file ? bitmap : await this.parts.decode(blob));
      return { id, w, h };
    } catch {
      return fail(PICTURE_ERRORS.save);
    } finally {
      this.state.set({ busy: this.state.get().busy - 1 });
    }
  }
}
