import type { Music } from "board-model";

/** How a kind of music sounds: its chords in semitones from a low C, the seconds of each bar, and the notes of a bar. */
interface Style {
  bar: number;
  chords: readonly (readonly number[])[];
  /** How many notes of the chord play one after the other in a bar. 0 lets the chord stand alone. */
  steps: number;
  wave: OscillatorType;
  /** The highest sound that gets through, in hertz. */
  cut: number;
}

export const STYLES: Readonly<Record<Music, Style>> = {
  calm: { bar: 8, chords: [[12, 19, 24, 28], [9, 16, 24, 28], [5, 12, 21, 24], [7, 14, 23, 26]], steps: 2, wave: "sine", cut: 900 },
  focus: { bar: 6, chords: [[9, 16, 19, 24], [5, 12, 16, 21], [12, 16, 19, 26], [7, 14, 17, 23]], steps: 6, wave: "triangle", cut: 1400 },
  bright: { bar: 4, chords: [[12, 16, 19, 23], [14, 17, 21, 24], [7, 14, 17, 23], [12, 19, 23, 28]], steps: 8, wave: "triangle", cut: 2600 },
};

export interface Note {
  /** Seconds after the bar starts. */
  at: number;
  seconds: number;
  hertz: number;
  loud: number;
}

const LOW_C = 65.41;
const hertzOf = (semitones: number): number => LOW_C * 2 ** (semitones / 12);

/** The notes of one bar. Its number alone decides them, so each page plays the same bar. */
export function barOf(music: Music, number: number): Note[] {
  const { bar, chords, steps } = STYLES[music];
  const chord = chords[number % chords.length] as readonly number[];
  const ground = chord.map((tone) => ({ at: 0, seconds: bar * 1.2, hertz: hertzOf(tone), loud: 0.12 }));
  const tune = Array.from({ length: steps }, (_, i) => {
    const tone = chord[(i * 3 + number) % chord.length] as number;
    return { at: (i * bar) / steps, seconds: (bar / steps) * 2, hertz: hertzOf(tone + 24), loud: 0.07 };
  });
  return [...ground, ...tune];
}

/** How far ahead the page plans its notes. A busy page then still plays on time. */
const AHEAD_S = 1.5;
const LOOK_MS = 500;

/** Plays the music of a session, and the sound at the end of a timer. The browser makes each note, so no file loads (ADR-0145). */
export class BoardMusic {
  private context: AudioContext | undefined;
  private out: GainNode | undefined;
  /** What the current music goes through. A change of music drops it with every note that it holds. */
  private bus: GainNode | undefined;
  private music: Music | "" = "";
  private planned = -1;
  private look: ReturnType<typeof setInterval> | undefined;
  private volume = 0.5;

  constructor(
    private readonly open: () => AudioContext | undefined = () => (typeof AudioContext === "undefined" ? undefined : new AudioContext()),
    private readonly now: () => number = Date.now,
  ) {}

  play(music: Music | ""): void {
    if (music === this.music) return;
    this.music = music;
    clearInterval(this.look);
    this.fade();
    if (!music) return;
    this.planned = -1;
    this.plan();
    this.look = setInterval(() => this.plan(), LOOK_MS);
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.context && this.out) this.out.gain.setTargetAtTime(volume, this.context.currentTime, 0.1);
  }

  /** Two notes that say that the time is up. */
  chime(): void {
    const ready = this.start();
    if (!ready || this.volume === 0) return;
    const { context, out } = ready;
    for (const [at, tone] of [[0, 43], [0.25, 48]] as const) this.note(context, out, context.currentTime + at, { at, seconds: 1.4, hertz: hertzOf(tone), loud: 0.35 }, "sine", 6000);
  }

  /** A browser plays nothing before the person pressed something. Each press tries again. */
  readonly wake = (): void => {
    if (this.context?.state === "suspended") void this.context.resume().catch(() => undefined);
  };

  destroy(): void {
    this.music = "";
    clearInterval(this.look);
    void this.context?.close().catch(() => undefined);
    this.context = this.out = this.bus = undefined;
  }

  private start(): { context: AudioContext; out: GainNode } | undefined {
    this.context ??= this.open();
    if (!this.context) return undefined;
    if (!this.out) {
      this.out = this.context.createGain();
      this.out.gain.value = this.volume;
      this.out.connect(this.context.destination);
    }
    this.wake();
    return { context: this.context, out: this.out };
  }

  private fade(): void {
    const { context, bus } = this;
    this.bus = undefined;
    if (!context || !bus) return;
    bus.gain.setTargetAtTime(0, context.currentTime, 0.4);
    setTimeout(() => bus.disconnect(), 3000);
  }

  /** Plans each bar that starts soon. All pages count bars from the same moment, so a room hears one music. */
  private plan(): void {
    const ready = this.music && this.start();
    if (!ready || ready.context.state !== "running") return;
    const { context, out } = ready;
    if (!this.bus) {
      this.bus = context.createGain();
      this.bus.connect(out);
    }
    const { bar, wave, cut } = STYLES[this.music as Music];
    const now = this.now() / 1000;
    const last = Math.floor((now + AHEAD_S) / bar);
    for (let number = Math.max(this.planned + 1, Math.floor(now / bar)); number <= last; number++) {
      const from = context.currentTime + number * bar - now;
      for (const note of barOf(this.music as Music, number)) if (from + note.at >= context.currentTime) this.note(context, this.bus, from + note.at, note, wave, cut);
      this.planned = number;
    }
  }

  private note(context: AudioContext, into: AudioNode, at: number, { seconds, hertz, loud }: Note, wave: OscillatorType, cut: number): void {
    const [tone, shape, filter] = [context.createOscillator(), context.createGain(), context.createBiquadFilter()];
    tone.type = wave;
    tone.frequency.value = hertz;
    filter.type = "lowpass";
    filter.frequency.value = cut;
    shape.gain.setValueAtTime(0, at);
    shape.gain.linearRampToValueAtTime(loud, at + Math.min(0.9, seconds / 4));
    shape.gain.linearRampToValueAtTime(0, at + seconds);
    tone.connect(filter).connect(shape).connect(into);
    tone.start(at);
    tone.stop(at + seconds);
    tone.onended = () => shape.disconnect();
  }
}
