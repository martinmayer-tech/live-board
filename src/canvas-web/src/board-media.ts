import { Store } from "./board-state.ts";

/** What the page knows about the videos and sounds of a board now. */
export interface MediaState {
  /** The file on its way to the server, and the share of it that is there. */
  adding: { name: string; share: number } | null;
}

/** What the server found on a web page. */
export interface Preview {
  title: string;
  about: string;
  site: string;
  cover: string;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;
export type SendProblem = "full" | "large" | "type" | "save" | "stopped";

export const MEDIA_ERRORS: Readonly<Record<Exclude<SendProblem, "stopped">, string>> = {
  full: "This board has no room for this file. One board holds 500 MB of video and sound.",
  large: "This file is too large. A video or a sound may have 50 MB at most.",
  type: "The board can't play this kind of file. Use MP4, MOV, WebM, MP3, M4A, WAV, FLAC, or Ogg.",
  save: "The file didn't reach the server. Try again once the board connects.",
};

/** The same limit as the server has (ADR-0153). */
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
/** Files that the page holds after they played, so a second press starts at once. */
const KEPT = 3;
const RETRIES_MS = [1_000, 4_000];

/** An id that nobody can guess, and that no other file has. */
export function newFileId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Sends and fetches the videos and sounds of one board, in parts (ADR-0153). */
export class BoardMedia {
  readonly state = new Store<MediaState>({ adding: null });
  private readonly have = new Map<string, Blob>();
  private stop: AbortController | undefined;

  constructor(
    /** The address of the board on the server. */
    private readonly board: string,
    private readonly headers: () => Promise<Record<string, string>>,
    private readonly fetch: FetchFn,
    private readonly rest: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  private async ask(path: string, method: string, body?: Blob | object, signal?: AbortSignal): Promise<Response> {
    const isJson = body !== undefined && !(body instanceof Blob);
    const headers = { ...(await this.headers()), ...(isJson ? { "Content-Type": "application/json" } : {}) };
    return this.fetch(`${this.board}${path}`, { method, headers, ...(body === undefined ? {} : { body: isJson ? JSON.stringify(body) : body }), ...(signal ? { signal } : {}) });
  }

  /** Sends one part, and tries again after a break of the network. */
  private async sendPart(path: string, part: Blob, signal: AbortSignal): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const wait = RETRIES_MS[attempt];
      try {
        const answer = await this.ask(path, "POST", part, signal);
        if (answer.status < 500 || wait === undefined) return answer;
      } catch (error) {
        if (signal.aborted || wait === undefined) throw error;
      }
      await this.rest(wait);
    }
  }

  /** Sends a file, and returns its id or the reason why it isn't there. A new file stops the one before it. */
  async send(file: Blob, name: string, id = newFileId()): Promise<{ id: string } | { problem: SendProblem }> {
    if (file.size > MAX_MEDIA_BYTES) return { problem: "large" };
    this.stop?.abort();
    const stop = new AbortController();
    this.stop = stop;
    const tell = (share: number) => this.stop === stop && this.state.set({ adding: { name, share } });
    tell(0);
    let begun = false;
    try {
      const answer = await this.ask("/media", "POST", { id, size: file.size }, stop.signal);
      if (answer.status === 409) {
        const { error } = (await answer.json()) as { error?: string };
        // A copy of an object names a file that the board has already.
        return error === "already-there" ? { id } : { problem: "full" };
      }
      if (!answer.ok) return { problem: answer.status === 413 ? "large" : "save" };
      begun = true;
      const { parts, partBytes } = (await answer.json()) as { parts: number; partBytes: number };
      for (let part = 0; part < parts; part++) {
        const sent = await this.sendPart(`/media/${id}/${part}`, file.slice(part * partBytes, (part + 1) * partBytes), stop.signal);
        if (!sent.ok) {
          this.drop(id);
          return { problem: sent.status === 415 ? "type" : "save" };
        }
        tell((part + 1) / parts);
      }
      this.keep(id, file);
      return { id };
    } catch {
      if (begun) this.drop(id);
      return { problem: stop.signal.aborted ? "stopped" : "save" };
    } finally {
      if (this.stop === stop) {
        this.stop = undefined;
        this.state.set({ adding: null });
      }
    }
  }

  /** Stops the file that is on its way. */
  cancel(): void {
    this.stop?.abort();
  }

  /** The server sweeps what stays behind, so nobody waits for this. */
  private drop(id: string): void {
    void this.ask(`/media/${id}`, "DELETE").catch(() => undefined);
  }

  private keep(id: string, blob: Blob): void {
    this.have.delete(id);
    this.have.set(id, blob);
    const [oldest] = this.have.keys();
    if (this.have.size > KEPT && oldest !== undefined) this.have.delete(oldest);
  }

  /** The whole file. Undefined when the server has none, or doesn't answer. */
  async blobOf(id: string, { onShare, signal, board = this.board }: { onShare?: (share: number) => void; signal?: AbortSignal; board?: string } = {}): Promise<Blob | undefined> {
    const had = this.have.get(id);
    if (had) return had;
    const read = async (path: string) => {
      const answer = await this.fetch(`${board}${path}`, { headers: await this.headers(), ...(signal ? { signal } : {}) });
      if (!answer.ok) throw new Error(`media ${answer.status}`);
      return answer;
    };
    try {
      const { parts, type } = (await (await read(`/media/${id}`)).json()) as { parts: number; type: string };
      const all: Blob[] = [];
      for (let part = 0; part < parts; part++) {
        all.push(await (await read(`/media/${id}/${part}`)).blob());
        onShare?.((part + 1) / parts);
      }
      const blob = new Blob(all, { type });
      this.keep(id, blob);
      return blob;
    } catch {
      return undefined;
    }
  }

  /** Brings files along from another board. Each keeps its id. Returns how many didn't come. */
  async bring(from: string, ids: readonly string[]): Promise<number> {
    const board = `${this.board.slice(0, this.board.lastIndexOf("/"))}/${from}`;
    let missed = 0;
    for (const id of new Set(ids)) {
      const blob = await this.blobOf(id, { board });
      if (!blob || "problem" in (await this.send(blob, "the files of the copy", id))) missed++;
    }
    return missed;
  }

  /** What a web page says about itself. Undefined when the server reads no pages, or didn't answer. */
  async preview(url: string): Promise<Preview | undefined> {
    try {
      const answer = await this.ask("/previews", "POST", { url });
      return answer.ok ? ((await answer.json()) as Preview) : undefined;
    } catch {
      return undefined;
    }
  }

  destroy(): void {
    this.cancel();
    this.have.clear();
  }
}
