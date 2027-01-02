import { MAX_WALK_MS, readTrack, type Cursor, type View } from "board-model";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHarness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import type { Walk, WalkClient } from "./walk-client.ts";
import type { VoicePlayer, VoiceRecorder } from "./walk-sound.ts";
import { WalkPointer } from "./walk-pointer.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { BoardWalks, TrackMaker } = await import("./board-walks.ts");
const { createWalkClient } = await import("./walk-client.ts");
const { TokenApiError } = await import("./agent-tokens.ts");
const { PresentPanel } = await import("./PresentPanel.tsx");
const { WalkBar } = await import("./WalkBar.tsx");
const { openVoice, recordVoice } = await import("./walk-sound.ts");

const VIEW: View = { x: 0, y: 0, w: 100, h: 50 };
const walk = (more: Partial<Walk> = {}): Walk => ({ id: "w1", title: "The plan", author: "Ada", ms: 1000, hasSound: true, createdAt: "2027-01-02T08:00:00Z", mayDelete: true, ...more });
const TRACK = { ms: 1000, steps: [[0, 0, 0, 100, 50], [1000, 100, 0, 100, 50, 5, 5]] };
const settle = () => new Promise((resolve) => setImmediate(resolve));
afterEach(() => vi.unstubAllGlobals());

function start(answers: Partial<WalkClient> = {}) {
  const client = {
    list: vi.fn(answers.list ?? (() => Promise.resolve([walk()]))), add: vi.fn(answers.add ?? (() => Promise.resolve("new"))), addSound: vi.fn(answers.addSound ?? (() => Promise.resolve())), track: vi.fn(answers.track ?? (() => Promise.resolve(TRACK as unknown))),
    sound: vi.fn(answers.sound ?? (() => Promise.resolve(new ArrayBuffer(2)))), remove: vi.fn(answers.remove ?? (() => Promise.resolve())),
  };
  const clock = { now: 0, run: undefined as (() => void) | undefined };
  const look = { view: VIEW, pointer: null as Cursor | null };
  const eye = { view: () => look.view, pointer: () => look.pointer, show: vi.fn(), clear: vi.fn() };
  const voice = { stop: vi.fn(() => Promise.resolve(new Blob(["voice"]) as Blob | null)) };
  const player = { play: vi.fn(), pause: vi.fn(), close: vi.fn() };
  const parts = {
    now: () => clock.now,
    every: (run: () => void) => {
      clock.run = run;
      return () => void (clock.run = undefined);
    },
    record: vi.fn(() => Promise.resolve(voice as VoiceRecorder)),
    open: vi.fn(() => Promise.resolve(player as VoicePlayer)),
  };
  const walks = new BoardWalks(client, eye, parts);
  const tick = (to: number) => {
    clock.now = to;
    clock.run?.();
  };
  return { walks, client, clock, look, eye, voice, player, parts, tick, now: () => walks.state.get() };
}

describe("0000162 REQ-003: the steps of a walk", () => {
  it("AC-1: a rest takes two steps, so the view stands still until it moves", () => {
    const maker = new TrackMaker();
    for (const at of [0, 100, 200, 300]) maker.see(at, VIEW, null);
    maker.see(300, { ...VIEW, x: 9 }, null);
    maker.see(400, { ...VIEW, x: 50 }, { x: 1, y: 2 });
    maker.see(500, { ...VIEW, x: 60 }, null);
    maker.see(600, { ...VIEW, x: 70 }, null);
    const track = maker.finish(550.4);
    expect(track).toEqual({ ms: 550, steps: [[0, 0, 0, 100, 50], [300, 0, 0, 100, 50], [400, 50, 0, 100, 50, 1, 2], [500, 60, 0, 100, 50]] });
    expect(readTrack(track)).toBeDefined();
  });

  it("AC-1: the shortest and the longest walk are valid", () => {
    const maker = new TrackMaker();
    maker.see(0, VIEW, null);
    expect([maker.finish(0).ms, maker.finish(MAX_WALK_MS + 90).ms]).toEqual([1, MAX_WALK_MS]);
    expect(readTrack(maker.finish(0))).toBeDefined();
  });
});

describe("0000162 REQ-003: recording", () => {
  it("AC-1: keeps the view, the pointer, and the voice", async () => {
    const { walks, client, look, voice, tick, now } = start();
    await walks.record(" The plan ", true);
    expect(now()).toMatchObject({ doing: "recording", hears: true });
    await walks.record("again", false);
    look.pointer = { x: 1, y: 2 };
    tick(100);
    expect(now().at).toBe(100);
    await Promise.all([walks.finish(), walks.finish()]);
    expect(client.add.mock.calls).toEqual([["The plan", { ms: 100, steps: [[0, 0, 0, 100, 50], [100, 0, 0, 100, 50, 1, 2]] }]]);
    expect(client.addSound).toHaveBeenCalledWith("new", expect.any(Blob));
    expect([voice.stop.mock.calls.length, now().doing, now().walks]).toEqual([1, "nothing", [walk()]]);
  });

  it("AC-1: ends by itself after five minutes", async () => {
    const { walks, client, tick, now } = start();
    await walks.record("", false);
    tick(MAX_WALK_MS - 1);
    expect(now().doing).toBe("recording");
    tick(MAX_WALK_MS + 20);
    await settle();
    expect(client.add.mock.calls[0]).toMatchObject(["A walk through the board", { ms: MAX_WALK_MS }]);
    expect([now().doing, client.addSound.mock.calls.length]).toEqual(["nothing", 0]);
  });

  it("AC-1: a person who throws a walk away keeps nothing", async () => {
    const { walks, client, voice, now } = start();
    walks.drop();
    await walks.record("x", true);
    walks.drop();
    expect([voice.stop.mock.calls.length, client.add.mock.calls.length, now().doing]).toEqual([1, 0, "nothing"]);
    // The browser still asks for the microphone when the person gives up.
    const slow = walks.record("x", true);
    walks.drop();
    await slow;
    expect([voice.stop.mock.calls.length, now().doing]).toEqual([2, "nothing"]);
  });

  it("AC-1: says what went wrong", async () => {
    const blocked = start();
    blocked.parts.record.mockRejectedValueOnce(new Error("no"));
    await blocked.walks.record("x", true);
    expect(blocked.now()).toMatchObject({ doing: "nothing", notice: expect.stringContaining("microphone") as string });
    const notices = async (answers: Partial<WalkClient>) => {
      const { walks, now } = start(answers);
      await walks.record("x", true);
      await walks.finish();
      return now().notice;
    };
    expect(await notices({ add: () => Promise.reject(new TokenApiError("too-many-walks")) })).toContain("holds no more walks");
    expect(await notices({ add: () => Promise.reject(new TokenApiError("read-only")) })).toContain("can't record");
    expect(await notices({ add: () => Promise.reject(new TokenApiError("internal")) })).toContain("didn't keep");
    expect(await notices({ add: () => Promise.reject(new Error("offline")) })).toContain("didn't keep");
    expect(await notices({ addSound: () => Promise.reject(new Error("x")) })).toContain("but not your voice");
    expect(await notices({ list: () => Promise.reject(new Error("x")) })).toContain("didn't load");
  });
});

describe("0000162 REQ-003: playing", () => {
  it("AC-2: shows the walk with its voice, pauses, moves, and starts again after the end", async () => {
    const { walks, eye, player, tick, now, clock } = start();
    clock.now = 50;
    await walks.play(walk());
    expect([now().doing, player.play.mock.calls]).toEqual(["playing", [[0]]]);
    tick(550);
    expect(eye.show).toHaveBeenLastCalledWith({ x: 50, y: 0, w: 100, h: 50 }, null);
    walks.pause();
    walks.pause();
    expect([now().doing, now().at, player.pause.mock.calls.length, clock.run]).toEqual(["paused", 500, 1, undefined]);
    walks.seek(200);
    expect([now().at, now().doing, player.play.mock.calls.length]).toEqual([200, "paused", 1]);
    walks.resume();
    expect(player.play).toHaveBeenLastCalledWith(200);
    walks.seek(5000);
    expect(player.play).toHaveBeenLastCalledWith(1000);
    walks.seek(-5);
    expect(player.play).toHaveBeenLastCalledWith(0);
    tick(99_000);
    expect(now()).toMatchObject({ doing: "paused", at: 1000 });
    expect(eye.show).toHaveBeenLastCalledWith({ x: 100, y: 0, w: 100, h: 50 }, { x: 5, y: 5 });
    walks.resume();
    expect(now()).toMatchObject({ doing: "playing", at: 0 });
    walks.close();
    walks.close();
    expect([eye.clear.mock.calls.length, player.close.mock.calls.length, now().walk, now().doing]).toEqual([1, 1, null, "nothing"]);
    walks.resume();
    walks.seek(10);
    expect(now()).toMatchObject({ doing: "nothing", at: 0 });
  });

  it("AC-2: a walk without a voice plays as well, and another one takes its place", async () => {
    const { walks, client, player, now } = start();
    await walks.play(walk());
    await walks.play(walk({ id: "w2", hasSound: false }));
    expect([player.close.mock.calls.length, client.sound.mock.calls, now().walk?.id, now().hears]).toEqual([1, [["w1"]], "w2", false]);
  });

  it("AC-2: says when the walk or its voice doesn't play", async () => {
    const mute = start();
    mute.parts.open.mockRejectedValueOnce(new Error("no codec"));
    await mute.walks.play(walk());
    expect(mute.now()).toMatchObject({ doing: "playing", hears: false, notice: expect.stringContaining("can't play the voice") as string });
    for (const track of [() => Promise.resolve({} as unknown), () => Promise.reject(new Error("offline"))]) {
      const { walks, now } = start({ track });
      await walks.play(walk());
      expect(now()).toMatchObject({ doing: "nothing", walk: null, notice: expect.stringContaining("didn't load") as string });
    }
  });

  it("AC-2: a walk that the person closed while it loaded stays closed", async () => {
    const { walks, player, now } = start();
    const slow = walks.play(walk());
    walks.close();
    await slow;
    expect([now().doing, player.close.mock.calls.length, player.play.mock.calls.length]).toEqual(["nothing", 1, 0]);
  });

  it("AC-1 and AC-2: a recording goes on when the person presses another walk", async () => {
    const { walks, client, now, voice, clock } = start();
    await walks.record("x", true);
    await walks.play(walk());
    expect([now().doing, client.track.mock.calls.length]).toEqual(["recording", 0]);
    walks.destroy();
    expect([voice.stop.mock.calls.length, clock.run]).toEqual([1, undefined]);
  });

  it("AC-3: deletes a walk, also while it plays", async () => {
    const { walks, client, now } = start();
    await walks.play(walk());
    await walks.remove(walk());
    expect([client.remove.mock.calls, now().walk, now().notice]).toEqual([[["w1"]], null, ""]);
    client.remove.mockRejectedValueOnce(new Error("x"));
    await walks.remove(walk());
    expect(now().notice).toContain("didn't delete");
  });
});

describe("0000162 REQ-003: the panel and the bar", () => {
  const open = (answers: Partial<WalkClient> = {}) => {
    const h = createHarness();
    const parts = start(answers);
    h.editor.showPanel("present");
    return { ...parts, h, panel: mount(createElement(PresentPanel, { editor: h.editor, walks: parts.walks })), bar: mount(createElement(WalkBar, { walks: parts.walks, editor: h.editor })) };
  };

  it("AC-1 and AC-3: a person records, finishes, and deletes after a second press", async () => {
    const { panel, bar, client, h, tick } = open({ list: () => Promise.resolve([]) });
    panel.text();
    await settle();
    expect(panel.text()).toContain("Nobody recorded a walk yet.");
    expect(bar.has("walk-bar")).toBe(false);
    (panel.named("walk-title")?.["onChange"] as (e: object) => void)({ target: { value: "Tour" } });
    panel.click("walk-voice");
    (panel.all((_, type) => type === "form")[0]?.["onSubmit"] as (e: object) => void)({ preventDefault: () => undefined });
    await settle();
    expect([panel.has("present-panel"), bar.text()]).toEqual([false, expect.stringContaining("Recording what you show")]);
    tick(1999);
    expect(bar.text()).toContain("0:01 / 5:00");
    client.list.mockResolvedValue([walk({ hasSound: false }), walk({ id: "w2", mayDelete: false, author: "" })]);
    bar.click("walk-finish");
    expect(bar.text()).toBe("Keeping the walk");
    await settle();
    expect(client.add.mock.calls[0]?.[0]).toBe("Tour");
    expect([h.editor.state.get().panel, panel.text().includes("Ada, "), panel.text().includes("no sound"), panel.all((props) => props["data-testid"] === "walk-delete").length]).toEqual(["present", true, true, 1]);
    panel.click("walk-delete");
    expect(client.remove).not.toHaveBeenCalled();
    panel.click("walk-delete-sure");
    await settle();
    expect(client.remove).toHaveBeenCalledWith("w1");
  });

  it("AC-2: plays from the list, and the bar pauses, moves, and closes", async () => {
    const { panel, bar, h, now, walks } = open();
    panel.text();
    await settle();
    panel.click("walk-play");
    await settle();
    expect([h.editor.state.get().panel, bar.text()]).toEqual([null, "The plan, by Ada0:00 / 0:01"]);
    bar.click("walk-pause");
    expect([now().doing, bar.has("Play")]).toEqual(["paused", true]);
    (bar.named("walk-place")?.["onChange"] as (e: object) => void)({ target: { value: "400" } });
    expect(now().at).toBe(400);
    bar.click("walk-pause");
    expect(now().doing).toBe("playing");
    bar.click("walk-close");
    expect(bar.has("walk-bar")).toBe(false);
    await walks.record("x", true);
    expect(bar.text()).toContain("what you show and say");
    bar.click("walk-drop");
    expect(now().doing).toBe("nothing");
  });

  it("AC-2: the panel comes back with the reason when a walk doesn't play", async () => {
    const { panel, h } = open({ track: () => Promise.reject(new Error("x")) });
    panel.text();
    await settle();
    panel.click("walk-play");
    await settle();
    expect([h.editor.state.get().panel, panel.named("walk-notice")?.["children"]]).toEqual(["present", expect.stringContaining("didn't load")]);
  });
});

describe("0000162 REQ-003: the routes of the page", () => {
  it("AC-1, AC-2, AC-3: calls each route with the token", async () => {
    const calls: unknown[][] = [];
    const answer = vi.fn((url: string, init?: RequestInit) => {
      calls.push([init?.method, url.replace("https://s.test/api/v1/boards/plan/walks", ""), (init?.headers as Record<string, string>)["Authorization"]]);
      return Promise.resolve(Response.json({ walks: [walk()], id: "new", track: TRACK }));
    });
    const client = createWalkClient("https://s.test", "board:plan", () => Promise.resolve("t"), answer);
    const sound = new Blob(["v"]);
    expect([await client.list(), await client.add("x", TRACK), await client.track("a")]).toEqual([[walk()], "new", TRACK]);
    await client.addSound("a", sound);
    expect((await client.sound("a")).byteLength).toBeGreaterThan(0);
    await client.remove("a");
    expect(calls).toEqual([["GET", "", "Bearer t"], ["POST", "", "Bearer t"], ["GET", "/a", "Bearer t"], ["POST", "/a/sound", "Bearer t"], ["GET", "/a/sound", "Bearer t"], ["DELETE", "/a", "Bearer t"]]);
    answer.mockResolvedValueOnce(new Response(null, { status: 413 }));
    await expect(client.addSound("a", sound)).rejects.toThrow("413");
    const open = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => Promise.resolve(new Response(null, { status: 204 })));
    await createWalkClient("https://s.test", "board:plan", undefined, open).addSound("a", sound);
    expect(open.mock.calls[0]?.[1]).toMatchObject({ headers: {}, body: sound });
  });
});

describe("0000162 REQ-003: the sound of the browser", () => {
  const track = { stop: vi.fn() };
  class Recorder {
    static isTypeSupported = (type: string) => type === "audio/mp4";
    state = "inactive";
    ondataavailable: ((e: { data: Blob }) => void) | undefined;
    onstop: (() => void) | undefined;
    mimeType: string;
    static heard: Blob = new Blob(["voice"]);
    constructor(_: unknown, options: { mimeType?: string }) {
      this.mimeType = options.mimeType ?? "";
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: Recorder.heard });
      this.onstop?.();
    }
  }
  beforeEach(() => {
    track.stop.mockClear();
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [track] }) } });
    vi.stubGlobal("MediaRecorder", Recorder);
  });

  it("AC-1: records in a kind that the browser knows, and frees the microphone", async () => {
    const sound = await (await recordVoice()).stop();
    expect([sound?.type, await sound?.text(), track.stop.mock.calls.length]).toEqual(["audio/mp4", "voice", 1]);
    Recorder.heard = new Blob([]);
    expect(await (await recordVoice()).stop()).toBeNull();
  });

  it("AC-1: frees the microphone when the recorder doesn't start", async () => {
    vi.stubGlobal("MediaRecorder", class { static isTypeSupported = () => false; constructor() { throw new Error("no"); } });
    await expect(recordVoice()).rejects.toThrow("no");
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it("AC-2: plays from any moment, and ends", async () => {
    const [starts, stops, closed] = [vi.fn(), vi.fn(), vi.fn(() => Promise.resolve())];
    const decode = vi.fn(() => Promise.resolve({ duration: 2 }));
    vi.stubGlobal("AudioContext", class { destination = {}; decodeAudioData = decode; close = closed; });
    vi.stubGlobal("AudioBufferSourceNode", class { connect = () => undefined; start = starts; stop = stops; });
    const voice = await openVoice(new ArrayBuffer(1));
    voice.play(0);
    voice.play(1500);
    expect([starts.mock.calls, stops.mock.calls.length]).toEqual([[[0, 0], [0, 1.5]], 1]);
    voice.play(2000);
    expect([starts.mock.calls.length, stops.mock.calls.length]).toEqual([2, 2]);
    voice.close();
    expect(closed).toHaveBeenCalledTimes(1);
    decode.mockRejectedValueOnce(new Error("no codec"));
    await expect(openVoice(new ArrayBuffer(1))).rejects.toThrow("no codec");
    expect(closed).toHaveBeenCalledTimes(2);
  });
});

it("0000162 REQ-003 AC-2: the recorded pointer keeps its place on the board", () => {
  const element = { className: "", dataset: {} as Record<string, string>, style: { transform: "" }, remove: vi.fn() };
  const create = vi.fn(() => element);
  vi.stubGlobal("document", { createElement: create });
  const append = vi.fn();
  const pointer = new WalkPointer({ append } as unknown as HTMLElement);
  pointer.draw({ x: 0, y: 0, zoom: 1 });
  expect(create).not.toHaveBeenCalled();
  pointer.place({ x: 10, y: 20 }, { x: 0, y: 0, zoom: 1 });
  expect(element.style.transform).toBe("translate(10px, 20px)");
  pointer.draw({ x: 5, y: 5, zoom: 2 });
  expect([element.style.transform, append.mock.calls.length]).toEqual(["translate(10px, 30px)", 1]);
  pointer.place(null, { x: 0, y: 0, zoom: 1 });
  expect(element.remove).toHaveBeenCalledTimes(1);
});
