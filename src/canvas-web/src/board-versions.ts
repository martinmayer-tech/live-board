import { listItems, restoreItems, type Author, type BoardItem } from "board-model";
import * as Y from "yjs";
import { createApiCall, TokenApiError, type FetchFn } from "./agent-tokens.ts";
import type { BoardEditor } from "./board-editor.ts";
import { boardIdOf } from "./board-name.ts";
import { BoardSession } from "./board-session.ts";
import { Store } from "./board-state.ts";

/** One version, as `GET /api/v1/boards/{id}/versions` lists it. */
export interface Version {
  id: string;
  /** Empty for a version that the server kept by itself. */
  name: string;
  author: string;
  createdAt: string;
  /** True when this person may delete it. */
  canDelete: boolean;
}

export interface VersionsView {
  /** The newest first, or null until they come. */
  versions: readonly Version[] | null;
  /** The version that shows, or `""`. */
  chosen: string;
  /** True once the chosen version can draw. */
  ready: boolean;
  busy: boolean;
  /** What went wrong last, in words for the person. */
  notice: string;
}

const NOTICES: Record<string, string> = {
  "too-many-versions": "This board has no room for more names. Delete a named version first.",
  "not-found": "This version is gone.",
  "too-many-requests": "Too many requests. Wait a minute, then try again.",
};
const FAILED = "The server didn't answer. Try again once the board connects.";

const noMask = (item: BoardItem): BoardItem => item;

/** The older versions of one board, and the one that a person looks at (ADR-0133). */
export class BoardVersions {
  readonly state = new Store<VersionsView>({ versions: null, chosen: "", ready: false, busy: false, notice: "" });
  /** The objects of the chosen version. One view draws it, and keeps its place from version to version. */
  readonly shown = new Y.Doc();
  /** Covers what others wrote in private when the version was made. It changes before `shown` does. */
  mask: (item: BoardItem) => BoardItem = noMask;
  onMask: ((mask: (item: BoardItem) => BoardItem) => void) | undefined;
  private version: Y.Doc | null = null;
  private readonly call: ReturnType<typeof createApiCall>;
  private readonly path: string;

  constructor(
    base: string,
    boardName: string,
    private readonly me: Author,
    accessToken?: () => Promise<string>,
    fetchFn?: FetchFn,
  ) {
    this.call = createApiCall(base, accessToken, fetchFn);
    this.path = `/api/v1/boards/${boardIdOf(boardName)}/versions`;
  }

  destroy(): void {
    this.version?.destroy();
    this.shown.destroy();
  }

  /** The objects of the chosen version, as this person may see them. */
  get items(): BoardItem[] {
    return listItems(this.shown).map(this.mask);
  }

  /** Runs one request. A failure becomes a notice, and the answer is then false. */
  private async run(work: () => Promise<void>): Promise<boolean> {
    this.state.set({ busy: true, notice: "" });
    try {
      await work();
      return true;
    } catch (error) {
      this.state.set({ notice: (error instanceof TokenApiError && NOTICES[error.code]) || FAILED });
      return false;
    } finally {
      this.state.set({ busy: false });
    }
  }

  private async read(): Promise<void> {
    const { versions } = (await (await this.call(this.path, "GET")).json()) as { versions: Version[] };
    this.state.set({ versions });
  }

  /** Loads the list, and shows the newest version. */
  async load(): Promise<void> {
    await this.run(() => this.read());
    const [newest] = this.state.get().versions ?? [];
    if (newest && !this.state.get().chosen) await this.open(newest.id);
  }

  async open(id: string): Promise<void> {
    this.state.set({ chosen: id, ready: false });
    await this.run(async () => {
      const bytes = new Uint8Array(await (await this.call(`${this.path}/${id}`, "GET")).arrayBuffer());
      // The person may have chosen another version while this one came.
      if (this.state.get().chosen !== id) return;
      const version = new Y.Doc();
      Y.applyUpdate(version, bytes);
      const session = new BoardSession(version, null, this.me.id);
      this.mask = session.mask;
      this.onMask?.(this.mask);
      restoreItems(this.shown, version);
      this.version?.destroy();
      this.version = version;
      this.state.set({ ready: true });
    });
  }

  /** Keeps the board as it is now, under a name. */
  keep(name: string): Promise<boolean> {
    return this.run(async () => {
      await this.call(this.path, "POST", { name });
      await this.read();
    });
  }

  rename(id: string, name: string): Promise<boolean> {
    return this.run(async () => {
      await this.call(`${this.path}/${id}`, "POST", { name });
      await this.read();
    });
  }

  /** Deletes a named version. The next one in the list then shows. */
  async remove(id: string): Promise<void> {
    const deleted = await this.run(async () => {
      await this.call(`${this.path}/${id}`, "DELETE");
      this.state.set({ chosen: "", ready: false });
      await this.read();
    });
    const [newest] = this.state.get().versions ?? [];
    if (deleted && newest) await this.open(newest.id);
  }

  /** Puts the chosen version on the board. The server first keeps the board as it is now, so nothing gets lost. */
  bringBack(editor: Pick<BoardEditor, "restore">): Promise<boolean> {
    const version = this.version;
    if (!version || !this.state.get().ready) return Promise.resolve(false);
    return this.run(async () => {
      await this.call(this.path, "POST", {});
      editor.restore(version);
    });
  }
}

/** The versions of each day, for a list with headings. */
export function byDay(versions: readonly Version[], now = new Date()): [day: string, versions: Version[]][] {
  const days = new Map<string, Version[]>();
  const dayOf = (date: Date) => date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  for (const version of versions) {
    const day = dayOf(new Date(version.createdAt));
    const label = day === dayOf(now) ? "Today" : day;
    days.set(label, [...(days.get(label) ?? []), version]);
  }
  return [...days];
}

export const timeOf = ({ createdAt }: Version): string => new Date(createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
