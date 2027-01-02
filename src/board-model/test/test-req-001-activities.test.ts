import { beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  ANSWERS_ROOT, MAX_CHOICES, MAX_QUESTION_LENGTH, MAX_ROOMS, MAX_TURNS, SESSION_ROOT, answerPoll, clearPoll, clearRooms, clearTurns, closePoll, nextTurn, rangeOf, readPollResult, readPresence, readSession,
  rebuildBoard, roomOf, setMusic, setNameless, shuffled, stampPresence, startPoll, startRooms, startTurns, type PollKind,
} from "../src/index.ts";

let doc: Y.Doc;
beforeEach(() => (doc = new Y.Doc()));
const set = (field: string, value: unknown) => doc.getMap(SESSION_ROOT).set(field, value);
const poll = () => readSession(doc).poll;
const ask = (kind: PollKind, choices: string[] = [], question = "Why?") => startPoll(doc, { kind, question, choices });
const result = (voter = "me") => readPollResult(doc, voter);
/** Chance that always takes the first place. */
const first = () => 0;

describe("polls (ADR-0145)", () => {
  it("asks with clean words, and refuses a question without answers to pick", () => {
    expect(ask("one", [" Yes ", "No", "No", "", "\u202eMaybe\n"], "  Ship\u200b it? ")).toBe(true);
    expect(poll()).toMatchObject({ kind: "one", question: "Ship it?", choices: ["Yes", "No", "Maybe"], open: true });
    const { id } = poll()!;
    expect([ask("one", ["Yes"]), ask("many", ["a", " a "]), ask("one", ["a", "b"], " "), ask("one", Array.from({ length: MAX_CHOICES + 1 }, (_, i) => `${i}`))]).toEqual([false, false, false, false]);
    expect(poll()!.id).toBe(id);
    expect(ask("words", ["left out"], "x".repeat(MAX_QUESTION_LENGTH + 5))).toBe(true);
    expect(poll()).toMatchObject({ choices: [], question: "x".repeat(MAX_QUESTION_LENGTH) });
  });

  it("one answer replaces the last, and none takes it back", () => {
    expect(answerPoll(doc, "me", ["a"])).toBe(false);
    ask("one", ["a", "b"]);
    expect([answerPoll(doc, "me", ["b"]), answerPoll(doc, "me", ["a", "b"]), answerPoll(doc, "you", ["b"])]).toEqual([true, true, true]);
    expect([result(), result("x").mine]).toEqual([{ people: 2, mine: ["a"], counts: [["a", 1], ["b", 1]] }, []]);
    answerPoll(doc, "me", []);
    answerPoll(doc, "you", ["no such answer"]);
    expect(result()).toEqual({ people: 0, mine: [], counts: [["a", 0], ["b", 0]] });
    expect(doc.getMap(ANSWERS_ROOT).size).toBe(0);
  });

  it("several answers each count, and a closed poll takes no more", () => {
    ask("many", ["a", "b", "c", "A"]);
    answerPoll(doc, "me:x", ["c", "a", "c", "A"]);
    answerPoll(doc, "you", ["a"]);
    expect(result("me:x")).toEqual({ people: 2, mine: ["a", "c", "A"], counts: [["a", 2], ["b", 0], ["c", 1], ["A", 1]] });
    closePoll(doc);
    expect([poll()!.open, answerPoll(doc, "me:x", ["b"]), result("me:x").mine]).toEqual([false, false, ["a", "c", "A"]]);
    clearPoll(doc);
    expect([poll(), doc.getMap(ANSWERS_ROOT).size, result()]).toEqual([null, 0, { people: 0, mine: [], counts: [] }]);
    closePoll(doc);
    expect(poll()).toBeNull();
  });

  it("own words come from the most to the fewest, whatever their case", () => {
    ask("words");
    answerPoll(doc, "a", ["Trust", " calm, really ", "", "fourth"]);
    answerPoll(doc, "b", ["trust", "Zeal"]);
    answerPoll(doc, "c", ["TRUST", "zeal", "art", "more"]);
    expect(result("a")).toEqual({ people: 3, mine: ["Trust", "calm  really"], counts: [["Trust", 3], ["Zeal", 2], ["art", 1], ["calm  really", 1]] });
  });

  it("a new poll starts without the answers of the last one", () => {
    ask("one", ["a", "b"]);
    answerPoll(doc, "me", ["a"]);
    ask("one", ["a", "b"]);
    expect([result().people, doc.getMap(ANSWERS_ROOT).size]).toEqual([0, 0]);
  });

  it("answers that no page writes count for nothing", () => {
    ask("one", ["a", "b"]);
    const { id } = poll()!;
    const root = doc.getMap(ANSWERS_ROOT);
    for (const [key, value] of [["other:me", "0"], [id, "0"], [`${id}:`, "0"], [`${id}:me:x`, "0"], [`${id}:${"x".repeat(401)}`, "0"], [`${id}:five`, 5], [`${id}:far`, "2"], [`${id}:neg`, "-1"], [`${id}:pad`, "00"], [`${id}:word`, "a"], [`${id}:long`, `0,${"1".repeat(400)}`]] as const) root.set(key, value);
    expect(result().people).toBe(0);
    root.set(`${id}:both`, "1,0");
    root.set(`${id}:${"x".repeat(400)}`, "0");
    expect(result().counts).toEqual([["a", 1], ["b", 1]]);
  });

  it.each([
    null, 5, {}, { id: "a", kind: "one", question: "q", choices: ["a", "b"] }, { id: "a b", kind: "one", question: "q", choices: ["a", "b"], open: true }, { id: "a", kind: "two", question: "q", choices: ["a", "b"], open: true },
    { id: "a", kind: "one", question: " ", choices: ["a", "b"], open: true }, { id: "a", kind: "one", question: 5, choices: ["a", "b"], open: true }, { id: "a", kind: "one", question: "q", choices: ["a"], open: true },
    { id: "a", kind: "one", question: "q", choices: ["a", ""], open: true }, { id: "a", kind: "one", question: "q", choices: ["a", 5], open: true }, { id: "a", kind: "words", question: "q", choices: ["a"], open: true },
    { id: "a", kind: "one", question: "q", choices: "ab", open: true }, { id: "a", kind: "one", question: "q", choices: Array.from({ length: 13 }, (_, i) => `${i}`), open: true },
  ])("reads the broken poll %# as none", (value) => {
    set("poll", value);
    expect(poll()).toBeNull();
  });

  it("an estimate has an average and a range", () => {
    expect(rangeOf([["1", 1], ["2,5", 0], ["3.5", 2], ["8", 1], ["?", 4], ["13", 0]])).toEqual({ average: 4, low: 1, high: 8 });
    expect([rangeOf([["?", 2]]), rangeOf([["1", 0]]), rangeOf([["1a", 1], ["a1", 1]]), rangeOf([["12,75", 2]])]).toEqual([null, null, null, { average: 12.75, low: 12.75, high: 12.75 }]);
  });
});

describe("turns and groups (ADR-0145)", () => {
  it("chance gives each order, and keeps every value", () => {
    expect(shuffled([1, 2, 3, 4], first)).toEqual([2, 3, 4, 1]);
    expect(shuffled([1, 2, 3, 4], () => 0.999)).toEqual([1, 2, 3, 4]);
    const values = [1, 2, 3];
    expect([shuffled(values).sort(), values, shuffled([])]).toEqual([[1, 2, 3], [1, 2, 3], []]);
  });

  it("the turn goes from person to person, and the round then ends", () => {
    startTurns(doc, ["Ada", "", "Bob", "\u200b", "Cy"], first);
    expect(readSession(doc).turns).toEqual({ names: ["Bob", "Cy", "Ada"], at: 0 });
    nextTurn(doc);
    nextTurn(doc);
    expect(readSession(doc).turns?.at).toBe(2);
    nextTurn(doc);
    expect(readSession(doc).turns).toBeNull();
    nextTurn(doc);
    startTurns(doc, [" a"], first);
    clearTurns(doc);
    expect(readSession(doc).turns).toBeNull();
    startTurns(doc, [], first);
    expect(readSession(doc).turns).toBeNull();
    startTurns(doc, Array.from({ length: MAX_TURNS + 1 }, (_, i) => `p${i}`));
    expect(readSession(doc).turns?.names).toHaveLength(MAX_TURNS);
  });

  it.each([5, { names: [], at: 0 }, { names: ["a"], at: 1 }, { names: ["a"], at: -1 }, { names: ["a", ""], at: 0 }, { names: ["a", 5], at: 0 }, { names: "abc", at: 0 }, { names: ["a"] }])("reads the broken turns %# as none", (value) => {
    set("turns", value);
    expect(readSession(doc).turns).toBeNull();
  });

  it("groups differ by one person at most, and a late person gets one too", () => {
    startRooms(doc, ["f1", "f2"], [10, 11, 12, 13, 14], first);
    const rooms = readSession(doc).rooms!;
    expect(rooms).toEqual({ frames: ["f1", "f2"], of: { 11: 0, 12: 1, 13: 0, 14: 1, 10: 0 } });
    expect([10, 11, 12, 99, 100].map((client) => roomOf(rooms, client))).toEqual(["f1", "f1", "f2", "f2", "f1"]);
    clearRooms(doc);
    expect(readSession(doc).rooms).toBeNull();
    startRooms(doc, [], [1]);
    expect(readSession(doc).rooms).toBeNull();
    startRooms(doc, Array.from({ length: MAX_ROOMS + 1 }, (_, i) => `f${i}`), [1]);
    expect(readSession(doc).rooms?.frames).toHaveLength(MAX_ROOMS);
  });

  it("drops places that no group has, and groups without frames", () => {
    set("rooms", { frames: ["f"], of: { 1: 0, 2: 1, 3: -1, 4: "0", 5: 0.5 } });
    expect(readSession(doc).rooms).toEqual({ frames: ["f"], of: { 1: 0 } });
    for (const bad of [5, { frames: [], of: {} }, { frames: ["a b"], of: {} }, { frames: ["a", 5], of: {} }, { frames: "ab", of: {} }]) {
      set("rooms", bad);
      expect(readSession(doc).rooms).toBeNull();
    }
    set("rooms", { frames: ["f"], of: Object.fromEntries(Array.from({ length: 1005 }, (_, i) => [i, 0])) });
    expect(Object.keys(readSession(doc).rooms!.of)).toHaveLength(1000);
  });
});

describe("music, names, and reactions (ADR-0145)", () => {
  it("knows its kinds of music, and hides names on a clear yes only", () => {
    setMusic(doc, "focus");
    setNameless(doc, true);
    expect(readSession(doc)).toMatchObject({ music: "focus", nameless: true });
    set("music", "loud");
    set("nameless", 1);
    expect(readSession(doc)).toMatchObject({ music: "", nameless: false });
  });

  it("a rebuilt board keeps what runs, and drops old answers", () => {
    ask("one", ["a", "b"]);
    answerPoll(doc, "me", ["b"]);
    doc.getMap(ANSWERS_ROOT).set("old:me", "0");
    doc.getMap(ANSWERS_ROOT).set(`${poll()!.id}:bad`, "9");
    startTurns(doc, ["Ada"], first);
    startRooms(doc, ["f"], [1], first);
    setMusic(doc, "calm");
    setNameless(doc, true);
    const next = rebuildBoard(doc);
    expect(readSession(next)).toEqual(readSession(doc));
    expect([next.getMap(ANSWERS_ROOT).size, readPollResult(next, "me").mine]).toEqual([1, ["b"]]);
    const empty = rebuildBoard(new Y.Doc());
    expect([empty.getMap(SESSION_ROOT).size, empty.getMap(ANSWERS_ROOT).size]).toEqual([0, 0]);
  });

  it("any single emoji is a reaction", () => {
    const stamped = stampPresence({ cursor: null, reaction: { stamp: "✋", at: 4 } }, { id: "a", name: "A" });
    expect(readPresence(stamped)?.reaction).toEqual({ stamp: "✋", at: 4 });
  });
});
