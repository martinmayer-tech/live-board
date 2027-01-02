import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { MAX_WALK_MS, MAX_WALK_TITLE, POSITION_LIMIT, addItem, createElement, listElements, readSession, readTrack, rebuildBoard, setTalk, updateItems, walkAt, walkStep, walkTitle } from "../src/index.ts";

const step = (at: number, ...more: number[]) => [at, 0, 0, 100, 50, ...more];

describe("0000162 REQ-003: the track of a walk", () => {
  it("AC-1: keeps whole numbers, and the pointer only when there is one", () => {
    expect(walkStep(12.4, { x: 1.6, y: -2.2, w: 0.2, h: 0.1 }, null)).toEqual([12, 2, -2, 1, 1]);
    expect(walkStep(0, { x: 0, y: 0, w: 10, h: 20 }, { x: 3.3, y: 4.5 })).toEqual([0, 0, 0, 10, 20, 3, 5]);
  });

  it("AC-1: reads a track that a page recorded", () => {
    const track = { ms: 200, steps: [step(0), step(100, 5, 6), step(200)] };
    expect(readTrack(track)).toEqual(track);
    expect(readTrack({ ms: MAX_WALK_MS, steps: [step(0)] })).toBeDefined();
    expect(readTrack({ ms: 9000, steps: Array.from({ length: 3100 }, (_, i) => step(i)) })).toBeDefined();
    expect(readTrack({ ms: 1, steps: [[0, POSITION_LIMIT, -POSITION_LIMIT, 1, 1]] })).toBeDefined();
  });

  it.each([
    ["nothing", undefined], ["no steps", { ms: 5, steps: [] }], ["steps that are no list", { ms: 5, steps: "x" }], ["no length", { ms: 0, steps: [step(0)] }], ["a part of a millisecond", { ms: 1.5, steps: [step(0)] }],
    ["too long", { ms: MAX_WALK_MS + 1, steps: [step(0)] }], ["too many steps", { ms: 9000, steps: Array.from({ length: 3101 }, (_, i) => step(i)) }],
    ["a late start", { ms: 5, steps: [step(1)] }], ["a time before the start", { ms: 5, steps: [step(-1)] }], ["a step that is no list", { ms: 5, steps: [{ length: 5 }] }], ["a step with half a pointer", { ms: 5, steps: [step(0, 1)] }],
    ["a word in a step", { ms: 5, steps: [[0, "0", 0, 1, 1]] }], ["no number", { ms: 5, steps: [[0, NaN, 0, 1, 1]] }], ["a place off the board", { ms: 5, steps: [[0, POSITION_LIMIT + 1, 0, 1, 1]] }],
    ["the same time twice", { ms: 5, steps: [step(0), step(0)] }], ["a step past the end", { ms: 5, steps: [step(0), step(6)] }], ["no width", { ms: 5, steps: [[0, 0, 0, 0, 1]] }], ["no height", { ms: 5, steps: [[0, 0, 0, 1, 0]] }],
  ])("AC-1: refuses a track with %s", (_, value) => {
    expect(readTrack(value)).toBeUndefined();
  });

  it("AC-2: moves evenly between two steps, and waits before the first and after the last", () => {
    const track = { ms: 300, steps: [[0, 0, 0, 100, 50, 0, 0], [100, 10, 20, 200, 150, 50, 60], [200, 10, 20, 200, 150]] };
    expect(walkAt(track, 0)).toEqual({ view: { x: 0, y: 0, w: 100, h: 50 }, cursor: { x: 0, y: 0 } });
    expect(walkAt(track, 50)).toEqual({ view: { x: 5, y: 10, w: 150, h: 100 }, cursor: { x: 25, y: 30 } });
    expect(walkAt(track, 100)).toEqual({ view: { x: 10, y: 20, w: 200, h: 150 }, cursor: { x: 50, y: 60 } });
    // The pointer waits at its last place, and goes with the step that has none.
    expect(walkAt(track, 150).cursor).toEqual({ x: 50, y: 60 });
    expect(walkAt(track, 200).cursor).toBeNull();
    expect(walkAt({ ms: 300, steps: [step(0), [100, 0, 0, 100, 50], [200, 100, 0, 100, 50]] }, 175).view.x).toBe(75);
    expect(walkAt(track, 999)).toEqual({ view: { x: 10, y: 20, w: 200, h: 150 }, cursor: null });
    expect(walkAt(track, -5).view.x).toBe(0);
  });

  it("AC-1: a title holds no hidden characters, and stays short", () => {
    expect(walkTitle("  The \u202eplan ")).toBe("The plan");
    expect(walkTitle("x".repeat(100))).toHaveLength(MAX_WALK_TITLE);
  });
});

describe("0000162 REQ-001: a frame as a slide", () => {
  it("AC-1: holds notes, a place, and whether it stays out", () => {
    const doc = new Y.Doc();
    const id = addItem(doc, { kind: "frame", x: 0, y: 0, w: 10, h: 10 });
    const frame = () => listElements(doc)[0];
    expect(frame()).toMatchObject({ notes: "", skip: false, step: 0 });
    updateItems(doc, new Map([[id, { notes: "Say hello", skip: true, step: 3 }]]));
    expect(frame()).toMatchObject({ notes: "Say hello", skip: true, step: 3 });
    for (const patch of [{ notes: "x".repeat(4001) }, { notes: 1 }, { step: -1 }, { step: 1.5 }, { step: 10_001 }, { skip: 1 }]) expect(() => createElement(doc, { kind: "frame", x: 0, y: 0, w: 10, h: 10, ...patch } as never)).toThrow("is not valid");
    createElement(doc, { kind: "frame", x: 0, y: 0, w: 10, h: 10, notes: "x".repeat(4000), step: 10_000 });
  });
});

describe("0000162 REQ-002: a talk on every page", () => {
  it("AC-1: names the presenter and the slide, and ends", () => {
    const doc = new Y.Doc();
    const talk = { by: 7, frame: "a".repeat(21) };
    setTalk(doc, talk);
    expect(readSession(doc).talk).toEqual(talk);
    expect(readSession(rebuildBoard(doc)).talk).toEqual(talk);
    setTalk(doc, null);
    expect(readSession(doc).talk).toBeNull();
    for (const bad of [{ by: 0, frame: talk.frame }, { by: 7, frame: "" }, { by: 7 }, 4, { by: 2 ** 32, frame: talk.frame }]) {
      doc.getMap("session").set("talk", bad);
      expect(readSession(doc).talk).toBeNull();
    }
  });
});
