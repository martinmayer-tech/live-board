import { readPresence, type Cursor, type Presence } from "board-model";
import { worldToScreen, type Camera, type Point } from "./camera.ts";

/** At most one cursor update per 50 ms, so 20 per second (NFR-002). */
export const SEND_INTERVAL_MS = 50;

export interface CursorThrottle {
  /** Queues a cursor. A `null` cursor goes out at once and drops a pending move. */
  push(cursor: Cursor | null): void;
  cancel(): void;
}

/** Sends the first move at once, then at most one move per interval. The last move always goes out. */
export function createCursorThrottle(send: (cursor: Cursor | null) => void, intervalMs = SEND_INTERVAL_MS): CursorThrottle {
  let pending: Cursor | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = () => {
    timer = undefined;
    if (pending === undefined) return;
    send(pending);
    pending = undefined;
    timer = setTimeout(tick, intervalMs);
  };
  return {
    push(cursor) {
      if (cursor === null) {
        pending = undefined;
        send(null);
        return;
      }
      pending = cursor;
      if (timer === undefined) tick();
    },
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending = undefined;
    },
  };
}

/** Another person on the board, as their presence shows them. */
export interface Peer extends Omit<Presence, "user"> {
  clientId: number;
  id: string;
  name: string;
  colour: string;
}

/** The part of the Yjs awareness that the peers read. */
export interface PeerSource {
  clientID: number;
  getStates(): Map<number, unknown>;
  on(event: "change", run: (change: PeerChange) => void): void;
  off(event: "change", run: (change: PeerChange) => void): void;
}
interface PeerChange {
  added: number[];
  updated: number[];
  removed: number[];
}

export type VoiceMark = "off" | "on" | "muted";

/** The other people on the board. It reads only those that changed, at most once a frame (ADR-0132). */
export class Peers {
  readonly all = new Map<number, Peer>();
  private readonly changed = new Set<number>();
  private readonly listeners = new Set<(changed: ReadonlySet<number>) => void>();
  private stopped = false;
  private readonly onChange = ({ added, updated, removed }: PeerChange): void => this.mark([...added, ...updated, ...removed]);

  constructor(
    private readonly source: PeerSource | null,
    private readonly nextFrame: (run: () => void) => void = (run) => void requestAnimationFrame(run),
  ) {
    source?.on("change", this.onChange);
    this.mark(source?.getStates().keys() ?? []);
  }

  /** The client of this page, or 0 without a connection. */
  get own(): number {
    return this.source?.clientID ?? 0;
  }

  subscribe(run: (changed: ReadonlySet<number>) => void): () => void {
    this.listeners.add(run);
    return () => this.listeners.delete(run);
  }

  destroy(): void {
    this.stopped = true;
    this.source?.off("change", this.onChange);
  }

  private mark(ids: Iterable<number>): void {
    const waits = this.changed.size > 0;
    for (const id of ids) if (id !== this.source?.clientID) this.changed.add(id);
    if (!waits && this.changed.size > 0) this.nextFrame(() => this.read());
  }

  private read(): void {
    if (this.stopped) return;
    const changed = new Set(this.changed);
    this.changed.clear();
    const states = this.source?.getStates();
    for (const clientId of changed) {
      const presence = readPresence(states?.get(clientId));
      if (!presence) {
        this.all.delete(clientId);
        continue;
      }
      const { user, ...rest } = presence;
      this.all.set(clientId, { clientId, ...user, ...rest });
    }
    for (const run of this.listeners) run(changed);
  }
}

const ARROW_PATH = "M0 0 L0 16 L4.5 12 L8 19 L10.5 18 L7 11 L13 11 Z";
/** The time that an emoji takes to rise. The style sheet uses the same. */
const RISE_MS = 2000;
/** The room between a frame and what it holds, on the screen. */
const AREA_GAP = 4;

/** Lets an emoji rise from a place, and takes it away. */
export function riseFrom(parent: HTMLElement, stamp: string, at: Point = { x: 0, y: 0 }, look = "rising"): void {
  const element = document.createElement("div");
  element.className = look;
  element.dataset["testid"] = "reaction";
  element.textContent = stamp;
  element.style.left = `${at.x}px`;
  element.style.top = `${at.y}px`;
  parent.append(element);
  setTimeout(() => element.remove(), RISE_MS);
}

/** Who the page shows in place of a name, while a group works without names (ADR-0145). */
export const NOBODY = { name: "Somebody", colour: "#5c6068" };

/** Draws the pointers of others, their words, and the frames around what they have selected. Text renders as text only. */
export class CursorLayer {
  private readonly pointers = new Map<number, HTMLElement>();
  private readonly areas = new Map<number, HTMLElement>();
  private readonly reactions = new Map<number, number>();
  /** Shows no names, or no pointers. Words and reactions still come through. */
  look = { nameless: false, pointers: true };

  constructor(private readonly overlay: HTMLElement) {}

  /** Draws the people that `ids` names, or everyone after the board moved. */
  render(peers: ReadonlyMap<number, Peer>, camera: Camera, voiceOf: (userId: string) => VoiceMark = () => "off", ids: Iterable<number> = peers.keys()): void {
    for (const id of ids) {
      const known = peers.get(id);
      const peer = known && this.look.nameless ? { ...known, ...NOBODY } : known;
      this.drawArea(id, peer, camera);
      this.drawPointer(id, peer, camera, voiceOf);
      if (!peer) this.reactions.delete(id);
    }
  }

  destroy(): void {
    for (const element of [...this.pointers.values(), ...this.areas.values()]) element.remove();
    this.pointers.clear();
    this.areas.clear();
  }

  private drawPointer(id: number, peer: Peer | undefined, camera: Camera, voiceOf: (userId: string) => VoiceMark): void {
    if (!peer?.cursor || (!this.look.pointers && !peer.words && !peer.reaction)) {
      this.pointers.get(id)?.remove();
      this.pointers.delete(id);
      return;
    }
    const element = this.pointers.get(id) ?? this.createPointer(id);
    setWords(element.querySelector("span") as HTMLElement, peer.name);
    setWords(element.querySelector("p") as HTMLElement, peer.words ?? "");
    element.style.setProperty("--cursor-colour", peer.colour);
    element.dataset["voice"] = voiceOf(peer.id);
    const at = worldToScreen(camera, peer.cursor);
    element.style.transform = `translate(${at.x}px, ${at.y}px)`;
    if (!peer.reaction || peer.reaction.at === this.reactions.get(id)) return;
    this.reactions.set(id, peer.reaction.at);
    riseFrom(element, peer.reaction.stamp);
  }

  private drawArea(id: number, peer: Peer | undefined, camera: Camera): void {
    if (!peer?.area || !this.look.pointers) {
      this.areas.get(id)?.remove();
      this.areas.delete(id);
      return;
    }
    const element = this.areas.get(id) ?? this.createArea(id);
    const { area, name, colour } = peer;
    const at = worldToScreen(camera, area);
    setWords(element.firstElementChild as HTMLElement, name);
    element.style.setProperty("--cursor-colour", colour);
    element.style.transform = `translate(${at.x - AREA_GAP}px, ${at.y - AREA_GAP}px)`;
    element.style.width = `${area.w * camera.zoom + 2 * AREA_GAP}px`;
    element.style.height = `${area.h * camera.zoom + 2 * AREA_GAP}px`;
  }

  private createArea(id: number): HTMLElement {
    const element = document.createElement("div");
    element.className = "remote-area";
    element.dataset["testid"] = "remote-area";
    element.append(document.createElement("span"));
    // The frames lie below the pointers.
    this.overlay.prepend(element);
    this.areas.set(id, element);
    return element;
  }

  private createPointer(id: number): HTMLElement {
    const element = document.createElement("div");
    element.className = "remote-cursor";
    element.dataset["testid"] = "remote-cursor";
    const svgNs = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNs, "svg");
    svg.setAttribute("width", "14");
    svg.setAttribute("height", "20");
    svg.setAttribute("viewBox", "0 0 14 20");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svgNs, "path");
    path.setAttribute("d", ARROW_PATH);
    svg.append(path);
    const words = document.createElement("p");
    // A screen reader says the words when they come.
    words.setAttribute("role", "status");
    element.append(svg, document.createElement("span"), words);
    this.overlay.append(element);
    this.pointers.set(id, element);
    return element;
  }
}

function setWords(element: HTMLElement, words: string): void {
  if (element.textContent !== words) element.textContent = words;
}
