import { beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  BALLOTS_ROOT, MAX_DOTS, SESSION_ROOT, addItem, authorMark, castVote, clearTimer, clearVote, closeVote, isPrivate, listItems, parseView, pauseTimer, readBallots,
  readPresence, readSession, rebuildBoard, runTimer, setLeader, setPrivate, stampPresence, startVote, timeLeft, totalVotes, votesOf,
} from "../src/index.ts";

let doc: Y.Doc;
const any = () => true;
const set = (field: string, value: unknown) => doc.getMap(SESSION_ROOT).set(field, value);
const own = (voter: string) => Object.fromEntries(votesOf(readBallots(doc, any), voter));

beforeEach(() => {
  doc = new Y.Doc();
});

describe("the timer (ADR-0117)", () => {
  it("runs, pauses, and goes on from where it was", () => {
    expect(readSession(doc)).toEqual({ timer: null, round: "", vote: null, leader: 0, talk: null, poll: null, turns: null, rooms: null, music: "", nameless: false });
    runTimer(doc, 60_000, 1000);
    expect(readSession(doc).timer).toEqual({ endsAt: 61_000, left: 60_000 });
    expect([1000, 31_000, 61_000, 90_000].map((now) => timeLeft(readSession(doc).timer!, now))).toEqual([60_000, 30_000, 0, 0]);
    pauseTimer(doc, 31_000);
    expect(readSession(doc).timer).toEqual({ endsAt: 0, left: 30_000 });
    expect(timeLeft(readSession(doc).timer!, 99_000)).toBe(30_000);
    clearTimer(doc);
    pauseTimer(doc, 5);
    expect(readSession(doc).timer).toBeNull();
  });

  it("keeps to a day at most", () => {
    runTimer(doc, 1e12, 0);
    expect(readSession(doc).timer!.left).toBe(86_400_000);
    runTimer(doc, -5, 10);
    expect(readSession(doc).timer).toEqual({ endsAt: 10, left: 0 });
    // A clock that is a week behind doesn't show a week.
    expect(timeLeft({ endsAt: 1e12, left: 5 }, 0)).toBe(86_400_000);
  });
});

describe("what a peer writes", () => {
  it.each([
    ["timer", [null, 5, "x", {}, { endsAt: -1, left: 5 }, { endsAt: 1.5, left: 5 }, { endsAt: 1 }, { endsAt: 1, left: 86_400_001 }], null],
    ["round", [null, 5, "a b", "", "x".repeat(65)], ""],
    ["vote", [null, "x", {}, { id: "v", dots: 0, open: true }, { id: "v", dots: MAX_DOTS + 1, open: true }, { id: "v", dots: 3, open: 1 }, { id: "a b", dots: 3, open: true }], null],
    ["leader", [null, "1", -1, 1.5, 2 ** 32], 0],
  ] as const)("reads a bad %s as nothing", (field, values, nothing) => {
    for (const value of values) {
      set(field, value);
      expect(readSession(doc)[field]).toBe(nothing);
    }
  });
});

describe("private writing", () => {
  it("hides what others wrote in this round, and nothing older", () => {
    setPrivate(doc, true);
    const { round } = readSession(doc);
    const [ada, alan] = [authorMark(round, "ada"), authorMark(round, "alan")];
    expect(ada).toMatch(/^[\w-]{12,64}$/);
    expect(ada).not.toBe(alan);
    expect(ada).not.toContain("ada");
    expect([isPrivate({ by: alan }, round, ada), isPrivate({ by: ada }, round, ada), isPrivate({ by: "" }, round, ada)]).toEqual([true, false, false]);
    setPrivate(doc, false);
    expect(readSession(doc).round).toBe("");
    expect([isPrivate({ by: alan }, "", ada), authorMark("", "ada")]).toEqual([false, ""]);
    setPrivate(doc, true);
    const next = readSession(doc).round;
    expect(next).not.toBe(round);
    expect(isPrivate({ by: alan }, next, authorMark(next, "ada"))).toBe(false);
  });

  it("keeps the mark on notes and elements through a history reset", () => {
    addItem(doc, { kind: "note", id: "n", x: 0, y: 0, by: "round_me" });
    addItem(doc, { kind: "shape", id: "s", x: 0, y: 0, w: 9, h: 9, by: "round_me" });
    expect(listItems(rebuildBoard(doc)).map(({ by }) => by)).toEqual(["round_me", "round_me"]);
  });
});

describe("votes", () => {
  beforeEach(() => startVote(doc, 3));

  it("gives each person their dots, and lets them take one back", () => {
    expect(["a", "a", "b", "b"].map((item) => castVote(doc, "ada", item, 1, any))).toEqual([true, true, true, false]);
    expect(castVote(doc, "alan", "b", 1, any)).toBe(true);
    expect([own("ada"), own("alan"), own("grace")]).toEqual([{ a: 2, b: 1 }, { b: 1 }, {}]);
    expect(Object.fromEntries(totalVotes(readBallots(doc, any)))).toEqual({ a: 2, b: 2 });
    expect([castVote(doc, "ada", "a", -1, any), castVote(doc, "ada", "b", -1, any), castVote(doc, "ada", "b", -1, any)]).toEqual([true, true, false]);
    expect(own("ada")).toEqual({ a: 1 });
    expect(doc.getMap(BALLOTS_ROOT).size).toBe(2);
  });

  it("ends, shows, and clears", () => {
    castVote(doc, "ada", "a", 1, any);
    closeVote(doc);
    expect(readSession(doc).vote).toMatchObject({ dots: 3, open: false });
    expect([castVote(doc, "ada", "a", 1, any), castVote(doc, "ada", "a", -1, any)]).toEqual([false, false]);
    expect(own("ada")).toEqual({ a: 1 });
    clearVote(doc);
    expect([readSession(doc).vote, doc.getMap(BALLOTS_ROOT).size, readBallots(doc, any).size]).toEqual([null, 0, 0]);
    closeVote(doc);
    expect(readSession(doc).vote).toBeNull();
  });

  it("starts anew without the old dots, within the limits", () => {
    castVote(doc, "ada", "a", 1, any);
    const { vote } = readSession(doc);
    startVote(doc, 99);
    expect(readSession(doc).vote).toMatchObject({ dots: MAX_DOTS, open: true });
    expect(readSession(doc).vote!.id).not.toBe(vote!.id);
    expect(own("ada")).toEqual({});
    startVote(doc, 0);
    expect(readSession(doc).vote!.dots).toBe(1);
  });

  it("gives the dots back when an item goes", () => {
    for (const item of ["a", "a", "a"]) castVote(doc, "ada", item, 1, any);
    const left = (item: string) => item !== "a";
    expect(readBallots(doc, left).size).toBe(0);
    expect(castVote(doc, "ada", "a", 1, left)).toBe(false);
    expect(castVote(doc, "ada", "b", 1, left)).toBe(true);
  });

  it("counts no more dots than a person has, and no broken ballot", () => {
    const id = readSession(doc).vote!.id;
    const root = doc.getMap(BALLOTS_ROOT);
    root.set(`${id}:eve:a`, 2);
    root.set(`${id}:eve:b`, 2);
    root.set(`${id}:eve:c`, 2);
    expect(own("eve")).toEqual({ a: 2, b: 1 });
    for (const [key, value] of [["old:mal:a", 1], [`${id}::a`, 1], [`${id}:mal:`, 1], [`${id}:mal:a:b`, 1], [`${id}:mal`, 1], [`${id}:mal:a`, 0], [`${id}:mal:b`, 1.5], [`${id}:mal:c`, "1"], [`${id}:${"m".repeat(401)}:a`, 1]] as const) root.set(key, value);
    expect(readBallots(doc, any).size).toBe(1);
  });

  it("takes any user id", () => {
    expect(castVote(doc, "a:b/ü", "x", 1, any)).toBe(true);
    expect(own("a:b/ü")).toEqual({ x: 1 });
  });

  it("survives a history reset with the rest of the session", () => {
    castVote(doc, "a:b", "x", 1, any);
    castVote(doc, "a:b", "x", 1, any);
    runTimer(doc, 5000, 0);
    setPrivate(doc, true);
    setLeader(doc, 42);
    const next = rebuildBoard(doc);
    expect(readSession(next)).toEqual(readSession(doc));
    expect(readSession(next).leader).toBe(42);
    expect([...readBallots(next, any)]).toEqual([...readBallots(doc, any)]);
    expect([...next.getMap(BALLOTS_ROOT).entries()]).toEqual([...doc.getMap(BALLOTS_ROOT).entries()]);
    expect(rebuildBoard(new Y.Doc()).getMap(SESSION_ROOT).size).toBe(0);
  });
});

describe("the view of a person", () => {
  const view = { x: -5, y: 6, w: 100, h: 50 };

  it("travels with the presence", () => {
    const stamped = stampPresence({ cursor: null, view: { ...view, extra: 1 } }, { id: "u", name: "Ada" });
    expect(stamped!.view).toEqual(view);
    expect(readPresence(stamped)!.view).toEqual(view);
  });

  it("stays out when it is missing or malformed", () => {
    const bad = [undefined, null, 5, {}, { ...view, w: 0 }, { ...view, h: -1 }, { ...view, x: "1" }, { ...view, y: Number.NaN }, { ...view, w: 1e10 }, { x: 0, y: 0, w: 1 }];
    for (const value of bad) {
      expect(parseView(value)).toBeUndefined();
      expect(stampPresence({ cursor: null, view: value }, { id: "u", name: "Ada" })).not.toHaveProperty("view");
    }
  });
});
