import { MUSIC } from "board-model";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { barOf, BoardMusic, STYLES } from "./board-music.ts";

/** The parts of Web Audio that the music uses, with a log of the notes. */
class FakeAudio {
  state = "running";
  currentTime = 0;
  destination = {};
  closed = 0;
  notes: { at: number; end: number; hertz: number }[] = [];
  gains: { gain: { value: number; aims: number[] }; cut: number }[] = [];
  createGain() {
    const node = {
      cut: 0,
      gain: { value: 1, aims: [] as number[], setTargetAtTime: (to: number) => void node.gain.aims.push(to), setValueAtTime: () => {}, linearRampToValueAtTime: () => {} },
      connect: (next: unknown) => next,
      disconnect: () => void node.cut++,
    };
    this.gains.push(node);
    return node;
  }
  createBiquadFilter = () => ({ type: "", frequency: { value: 0 }, connect: (next: unknown) => next });
  createOscillator() {
    const note = { at: 0, end: 0, hertz: 0 };
    const node = { type: "", frequency: { set value(hertz: number) { note.hertz = hertz; } }, onended: null, connect: (next: unknown) => next, start: (at: number) => void (note.at = at), stop: (at: number) => void (note.end = at) };
    this.notes.push(note);
    return node;
  }
  resume = vi.fn(() => Promise.resolve(undefined));
  close = () => Promise.resolve(void this.closed++);
}

let audio: FakeAudio;
let music: BoardMusic;
beforeEach(() => {
  vi.useFakeTimers({ now: 80_000 });
  audio = new FakeAudio();
  music = new BoardMusic(() => audio as unknown as AudioContext);
});
afterEach(() => vi.useRealTimers());
const pass = (ms: number) => {
  for (let gone = 0; gone < ms; gone += 500) {
    audio.currentTime += 0.5;
    vi.advanceTimersByTime(500);
  }
};

describe("REQ-004: the music of a session (ADR-0145)", () => {
  it.each(MUSIC)("each bar of %s has notes that people hear, inside the bar", (kind) => {
    for (let number = 0; number < 8; number++) {
      const notes = barOf(kind, number);
      expect(notes).toEqual(barOf(kind, number));
      expect(notes.length).toBeGreaterThan(4);
      for (const { at, hertz, loud } of notes) expect([at >= 0 && at < STYLES[kind].bar, hertz > 60 && hertz < 2000, loud > 0 && loud < 0.2]).toEqual([true, true, true]);
    }
  });

  it("plans each bar once, and stops with the music", () => {
    music.play("bright");
    music.play("bright");
    const inBar = barOf("bright", 20).length;
    expect(audio.notes).toHaveLength(inBar);
    pass(8000);
    expect(audio.notes).toHaveLength(3 * inBar);
    expect(audio.notes[inBar]!.at).toBeCloseTo(4);
    music.play("");
    expect(audio.gains[1]!.gain.aims).toEqual([0]);
    pass(8000);
    expect([audio.notes.length, audio.gains[1]!.cut]).toEqual([3 * inBar, 1]);
  });

  it("a page that joins in the middle of a bar skips the notes that are over", () => {
    vi.setSystemTime(82_000);
    music.play("bright");
    expect(audio.notes).toHaveLength(4);
    expect(audio.notes[0]!.at).toBeCloseTo(0);
  });

  it("waits for the first press where the browser wants one", () => {
    audio.state = "suspended";
    audio.resume = vi.fn(() => Promise.resolve(undefined));
    music.play("calm");
    expect(audio.notes).toEqual([]);
    audio.state = "running";
    vi.advanceTimersByTime(500);
    expect(audio.notes.length).toBeGreaterThan(0);
  });

  it("sets the volume, and a silent page hears no sound at the end of a timer", () => {
    music.chime();
    expect(audio.notes).toHaveLength(2);
    music.setVolume(0);
    expect(audio.gains[0]!.gain).toMatchObject({ value: 0.5, aims: [0] });
    music.chime();
    expect(audio.notes).toHaveLength(2);
    music.destroy();
    expect(audio.closed).toBe(1);
    music.play("calm");
    music.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a browser without sound stays quiet", () => {
    const silent = new BoardMusic(() => undefined);
    silent.play("calm");
    silent.chime();
    silent.wake();
    silent.setVolume(1);
    silent.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
