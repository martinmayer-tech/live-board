import { colourForUser } from "board-model";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCursorThrottle, Peers, SEND_INTERVAL_MS, type PeerSource } from "./cursors.ts";

describe("REQ-003 live cursors", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("AC-3: sends at most 20 updates per second and always sends the last position", () => {
    const sent: Array<{ x: number; y: number } | null> = [];
    const throttle = createCursorThrottle((cursor) => sent.push(cursor));
    for (let i = 0; i < 100; i++) {
      throttle.push({ x: i, y: i });
      vi.advanceTimersByTime(10);
    }
    vi.advanceTimersByTime(SEND_INTERVAL_MS);
    expect(SEND_INTERVAL_MS).toBe(50);
    expect(sent.length).toBeLessThanOrEqual(21);
    expect(sent.at(-1)).toEqual({ x: 99, y: 99 });
  });

  it("sends a null cursor at once and drops a pending move", () => {
    const sent: Array<{ x: number; y: number } | null> = [];
    const throttle = createCursorThrottle((cursor) => sent.push(cursor));
    throttle.push({ x: 1, y: 1 });
    throttle.push({ x: 2, y: 2 });
    throttle.push(null);
    vi.advanceTimersByTime(200);
    expect(sent).toEqual([{ x: 1, y: 1 }, null]);
  });

  type Listener = Parameters<PeerSource["on"]>[1];
  /** A stand-in for the awareness of a board, which this page joins as client 1. */
  function setup() {
    const states = new Map<number, unknown>([[1, person("me")]]);
    const listeners = new Set<Listener>();
    const frames: (() => void)[] = [];
    const getStates = vi.fn(() => states);
    const source: PeerSource = { clientID: 1, getStates, on: (_, run) => listeners.add(run), off: (_, run) => listeners.delete(run) };
    const peers = new Peers(source, (run) => frames.push(run));
    const drawn = vi.fn();
    peers.subscribe((changed) => void drawn([...changed]));
    return {
      peers,
      drawn,
      frames,
      listeners,
      set: (id: number, state: unknown): void => {
        const known = states.has(id);
        if (state === null) states.delete(id);
        else states.set(id, state);
        const change = { added: known ? [] : [id], updated: known && state !== null ? [id] : [], removed: state === null ? [id] : [] };
        for (const run of listeners) run(change);
      },
      frame: () => frames.splice(0).forEach((run) => run()),
    };
  }
  const person = (id: string, more: object = {}) => ({ user: { id, name: id.toUpperCase(), colour: colourForUser(id) }, cursor: { x: 1, y: 2 }, ...more });

  it("reads each person, and skips itself and bad states", () => {
    const { peers, set, frame } = setup();
    set(2, person("ada", { words: "hello", area: { x: 0, y: 0, w: 5, h: 5 } }));
    set(3, { cursor: { x: 1, y: 1 } });
    set(1, person("me"));
    expect(peers.all.size).toBe(0);
    frame();
    expect([...peers.all.values()]).toEqual([
      { clientId: 2, id: "ada", name: "ADA", colour: colourForUser("ada"), cursor: { x: 1, y: 2 }, words: "hello", area: { x: 0, y: 0, w: 5, h: 5 } },
    ]);
  });

  it("draws only the people that changed, and once for each frame", () => {
    const { peers, drawn, frames, set, frame } = setup();
    for (const id of [2, 3, 4]) set(id, person(`p${id}`));
    frame();
    drawn.mockClear();
    for (let x = 0; x < 50; x++) set(3, person("p3", { cursor: { x, y: 0 } }));
    expect(frames).toHaveLength(1);
    frame();
    expect(drawn.mock.calls).toEqual([[[3]]]);
    expect(peers.all.get(3)?.cursor).toEqual({ x: 49, y: 0 });
    set(4, null);
    frame();
    expect(drawn).toHaveBeenLastCalledWith([4]);
    expect([...peers.all.keys()]).toEqual([2, 3]);
  });

  it("knows the people who were there before, and stops with the board", () => {
    const { listeners } = setup();
    const states = new Map<number, unknown>([[7, person("bo")]]);
    const frames: (() => void)[] = [];
    const early = new Peers({ clientID: 1, getStates: () => states, on: (_, run) => listeners.add(run), off: (_, run) => listeners.delete(run) }, (run) => frames.push(run));
    const run = vi.fn();
    const stop = early.subscribe(run);
    frames.splice(0).forEach((each) => each());
    expect(early.all.get(7)?.name).toBe("BO");
    expect(run).toHaveBeenCalledTimes(1);
    stop();
    early.destroy();
    expect(listeners.size).toBe(1);
    expect(new Peers(null).all.size).toBe(0);
  });
});
