import { MAX_WALK_MS, readTrack, walkAt, walkStep, walkTitle, type Cursor, type View, type WalkStep, type WalkTrack } from "board-model";
import { Store } from "./board-state.ts";
import { TokenApiError } from "./agent-tokens.ts";
import type { Walk, WalkClient } from "./walk-client.ts";
import { openVoice, recordVoice, type VoicePlayer, type VoiceRecorder } from "./walk-sound.ts";

const TICK_MS = 100;

export interface WalksState {
  /** Undefined until the server answers. */
  walks: readonly Walk[] | undefined;
  /** What the page does now. It either records or plays. */
  doing: "nothing" | "starting" | "recording" | "saving" | "playing" | "paused";
  /** The milliseconds since the start of the walk. */
  at: number;
  /** The walk that plays. */
  walk: Walk | null;
  hears: boolean;
  /** What went wrong, in words for the person. */
  notice: string;
}

/** What the page shows right now. */
export interface WalkEye {
  view: () => View;
  pointer: () => Cursor | null;
  show: (view: View, cursor: Cursor | null) => void;
  /** Takes the recorded pointer off the page. */
  clear: () => void;
}

export interface WalkParts {
  now: () => number;
  every: (run: () => void, ms: number) => () => void;
  record: () => Promise<VoiceRecorder>;
  open: (bytes: ArrayBuffer) => Promise<VoicePlayer>;
}
const browserParts: WalkParts = {
  now: () => performance.now(),
  every: (run, ms) => {
    const id = setInterval(run, ms);
    return () => clearInterval(id);
  },
  record: recordVoice,
  open: openVoice,
};

const sameLook = (a: WalkStep, b: WalkStep): boolean => a.length === b.length && a.every((value, i) => i === 0 || value === b[i]);

/** Collects the steps of a walk. A rest takes two steps, one at its start and one at its end. */
export class TrackMaker {
  private readonly steps: WalkStep[] = [];
  private rest: number | undefined;

  see(at: number, view: View, cursor: Cursor | null): void {
    const step = walkStep(at, view, cursor);
    const last = this.steps.at(-1);
    const end = this.rest ?? last?.[0];
    if (end !== undefined && (step[0] as number) <= end) return;
    if (last && sameLook(step, last)) {
      this.rest = step[0];
      return;
    }
    if (last && this.rest !== undefined) this.steps.push([this.rest, ...last.slice(1)]);
    this.rest = undefined;
    this.steps.push(step);
  }

  finish(ms: number): WalkTrack {
    return { ms: Math.max(1, Math.min(MAX_WALK_MS, Math.round(ms))), steps: this.steps.filter(([at]) => (at as number) <= Math.max(1, Math.round(ms))) };
  }
}

const SAVE_FAULTS: Readonly<Record<string, string>> = {
  "too-many-walks": "This board holds no more walks. Delete one first.",
  "read-only": "You can't record on this board.",
};

/** Records a walk through the board, and plays the walks of others (ADR-0146). */
export class BoardWalks {
  readonly state = new Store<WalksState>({ walks: undefined, doing: "nothing", at: 0, walk: null, hears: false, notice: "" });
  private stopClock = () => {};
  private voice: VoiceRecorder | null = null;
  private player: VoicePlayer | null = null;
  private track: WalkTrack | undefined;
  private maker = new TrackMaker();
  private began = 0;
  /** Grows with each start and end, so a late answer changes nothing. */
  private turn = 0;
  private title = "";

  constructor(
    private readonly client: WalkClient,
    private readonly eye: WalkEye,
    private readonly parts: WalkParts = browserParts,
  ) {}

  destroy(): void {
    this.turn++;
    this.stopClock();
    void this.voice?.stop();
    this.player?.close();
  }

  async load(): Promise<void> {
    try {
      this.state.set({ walks: await this.client.list() });
    } catch {
      this.state.set({ notice: "The walks of this board didn't load. Try again later." });
    }
  }

  /** Starts to record the view, the pointer, and the voice if the person wants it. */
  async record(title: string, withVoice: boolean): Promise<void> {
    if (this.state.get().doing !== "nothing") return;
    const turn = ++this.turn;
    this.title = walkTitle(title) || "A walk through the board";
    this.state.set({ doing: "starting", notice: "", at: 0, hears: withVoice });
    if (withVoice) {
      try {
        const voice = await this.parts.record();
        if (turn !== this.turn) return void voice.stop();
        this.voice = voice;
      } catch {
        if (turn === this.turn) this.state.set({ doing: "nothing", notice: "The page can't use your microphone. Allow it, or record without your voice." });
        return;
      }
    }
    this.maker = new TrackMaker();
    this.began = this.parts.now();
    this.state.set({ doing: "recording" });
    this.look();
    this.stopClock = this.parts.every(() => this.look(), TICK_MS);
  }

  private look(): void {
    const at = this.parts.now() - this.began;
    this.state.set({ at });
    if (at >= MAX_WALK_MS) return void this.finish();
    this.maker.see(at, this.eye.view(), this.eye.pointer());
  }

  /** Ends the recording, and keeps it. */
  async finish(): Promise<void> {
    if (this.state.get().doing !== "recording") return;
    const turn = ++this.turn;
    this.stopClock();
    const track = this.maker.finish(this.parts.now() - this.began);
    this.state.set({ doing: "saving" });
    let notice = "";
    try {
      const sound = await this.takeVoice();
      const id = await this.client.add(this.title, track);
      if (sound) await this.client.addSound(id, sound).catch(() => (notice = "The server kept the walk, but not your voice. Delete it and record again."));
    } catch (error) {
      notice = (error instanceof TokenApiError && SAVE_FAULTS[error.code]) || "The server didn't keep the walk. Record it again.";
    }
    if (turn !== this.turn) return;
    this.state.set({ doing: "nothing", notice });
    await this.load();
  }

  /** Ends the recording, and keeps nothing. */
  drop(): void {
    if (this.state.get().doing !== "recording" && this.state.get().doing !== "starting") return;
    this.turn++;
    this.stopClock();
    void this.takeVoice();
    this.state.set({ doing: "nothing" });
  }

  private async takeVoice(): Promise<Blob | null> {
    const { voice } = this;
    this.voice = null;
    return voice ? voice.stop() : null;
  }

  async play(walk: Walk): Promise<void> {
    const { doing } = this.state.get();
    if (doing === "recording" || doing === "saving" || doing === "starting") return;
    this.close();
    const turn = ++this.turn;
    this.state.set({ doing: "starting", walk, at: 0, hears: walk.hasSound, notice: "" });
    try {
      const [track, sound] = await Promise.all([this.client.track(walk.id), walk.hasSound ? this.client.sound(walk.id) : null]);
      const read = readTrack(track);
      if (!read) throw new Error("The track of the walk is not valid");
      // A browser that can't play the sound still shows the walk.
      const player = sound && (await this.parts.open(sound).catch(() => null));
      if (turn !== this.turn) return void player?.close();
      this.track = read;
      this.player = player;
      if (sound && !player) this.state.set({ hears: false, notice: "This browser can't play the voice of this walk." });
      this.go(0);
    } catch {
      if (turn === this.turn) this.state.set({ doing: "nothing", walk: null, notice: "The walk didn't load. Try again later." });
    }
  }

  private go(from: number): void {
    this.began = this.parts.now() - from;
    this.player?.play(from);
    this.state.set({ doing: "playing", at: from });
    this.show(from);
    this.stopClock();
    this.stopClock = this.parts.every(() => this.step(), 1000 / 60);
  }

  private step(): void {
    const { track } = this;
    if (!track) return;
    const at = Math.min(track.ms, this.parts.now() - this.began);
    this.state.set({ at });
    this.show(at);
    if (at === track.ms) this.pause();
  }

  private show(at: number): void {
    if (!this.track) return;
    const { view, cursor } = walkAt(this.track, at);
    this.eye.show(view, cursor);
  }

  pause(): void {
    if (this.state.get().doing !== "playing") return;
    this.stopClock();
    this.player?.pause();
    this.state.set({ doing: "paused" });
  }

  /** Goes on after a pause, and starts again after the end. */
  resume(): void {
    const { doing, at } = this.state.get();
    if (doing === "paused" && this.track) this.go(at >= this.track.ms ? 0 : at);
  }

  seek(at: number): void {
    const { doing } = this.state.get();
    if (!this.track || (doing !== "playing" && doing !== "paused")) return;
    const to = Math.max(0, Math.min(this.track.ms, at));
    if (doing === "playing") return this.go(to);
    this.state.set({ at: to });
    this.show(to);
  }

  /** Ends the walk that plays. */
  close(): void {
    if (!this.state.get().walk) return;
    this.turn++;
    this.stopClock();
    this.player?.close();
    this.player = null;
    this.track = undefined;
    this.eye.clear();
    this.state.set({ doing: "nothing", walk: null, at: 0 });
  }

  async remove(walk: Walk): Promise<void> {
    if (this.state.get().walk?.id === walk.id) this.close();
    this.state.set({ notice: "" });
    await this.client.remove(walk.id).catch(() => this.state.set({ notice: "The server didn't delete the walk. Try again." }));
    await this.load();
  }
}
