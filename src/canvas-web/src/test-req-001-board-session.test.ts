import { addItem, listItems, startVote, stampPresence, type BoardItem, type View } from "board-model";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { BoardSession, canVoteOn, clockText, guestId, HIDDEN_TEXT, type Awareness } from "./board-session.ts";
import { coverCamera } from "./camera.ts";
import { createHarness } from "./editor-harness.ts";

/** Presence of a few people, with no server. */
class FakeAwareness implements Awareness {
  readonly states = new Map<number, unknown>();
  private readonly runs = new Set<() => void>();
  constructor(readonly clientID: number) {}
  getStates = () => this.states;
  on = (_: "change", run: () => void) => void this.runs.add(run);
  off = (_: "change", run: () => void) => void this.runs.delete(run);
  put(id: number, name: string, view?: View): void {
    this.states.set(id, stampPresence({ cursor: null, view }, { id: name, name }));
    for (const run of this.runs) run();
  }
  drop(id: number): void {
    this.states.delete(id);
    for (const run of this.runs) run();
  }
  get listeners(): number {
    return this.runs.size;
  }
}

const view = { x: 10, y: 20, w: 400, h: 300 };
let doc: Y.Doc;
let around: FakeAwareness;
let session: BoardSession;
let seen: View[];
const names = () => session.state.get().people.map((person) => person.name);

beforeEach(() => {
  doc = new Y.Doc();
  around = new FakeAwareness(1);
  session = new BoardSession(doc, around, "me");
  seen = [];
  session.onView = (shown) => seen.push(shown);
});

describe("req-001-workshop-tools: people and views (ADR-0117)", () => {
  it("lists the others, and follows one until they leave", () => {
    around.put(1, "Me");
    around.put(2, "Ada", view);
    expect(names()).toEqual(["Ada"]);
    session.follow(2);
    expect(seen).toEqual([view]);
    around.put(2, "Ada", view);
    expect(seen).toHaveLength(1);
    around.put(2, "Ada", { ...view, x: 50 });
    expect(seen[1]!.x).toBe(50);
    around.drop(2);
    expect([session.state.get().following, names()]).toEqual([0, []]);
  });

  it("follows a leader, and lets go when they stop", () => {
    const other = new FakeAwareness(2);
    const lead = new BoardSession(doc, other, "ada");
    around.put(2, "Ada", view);
    lead.lead(true);
    expect([lead.leads, lead.state.get().following, session.leads, session.state.get().following]).toEqual([true, 0, false, 2]);
    session.follow(0);
    around.put(2, "Ada", { ...view, x: 60 });
    expect(seen).toEqual([view]);
    lead.lead(false);
    lead.lead(true);
    expect(session.state.get().following).toBe(2);
    lead.lead(false);
    expect([lead.leads, session.state.get().following]).toEqual([false, 0]);
  });

  it("takes a person who joins late to the leader, and stays put for a leader who left", () => {
    new BoardSession(doc, new FakeAwareness(2), "ada").lead(true);
    const late = new BoardSession(doc, around, "late");
    expect(late.state.get().following).toBe(0);
    around.put(3, "Alan", view);
    expect(late.state.get().following).toBe(0);
    around.put(2, "Ada", view);
    expect(late.state.get().following).toBe(2);
  });

  it("stops listening once the page closes", () => {
    session.destroy();
    expect(around.listeners).toBe(0);
    startVote(doc, 3);
    expect(session.state.get().vote).toBeNull();
    const alone = new BoardSession(doc, null, "me");
    alone.lead(true);
    expect([alone.leads, alone.state.get().people]).toEqual([false, []]);
  });

  it("shows a whole view on a screen of another shape", () => {
    expect(coverCamera({ x: 0, y: 0, w: 400, h: 300 }, { w: 800, h: 300 })).toEqual({ x: -200, y: 0, zoom: 1 });
    expect(coverCamera({ x: 0, y: 0, w: 1, h: 1 }, { w: 800, h: 800 }).zoom).toBe(8);
    expect(coverCamera({ x: 0, y: 0, w: 1e6, h: 1 }, { w: 800, h: 800 }).zoom).toBe(0.1);
  });
});

describe("req-001-workshop-tools: the timer", () => {
  it("starts, pauses, goes on, takes more time, and stops", () => {
    session.resume(0);
    session.addTime(5, 0);
    expect(session.state.get().timer).toBeNull();
    session.startTimer(60_000, 0);
    session.pause(20_000);
    session.addTime(60_000, 20_000);
    expect(session.state.get().timer).toEqual({ endsAt: 0, left: 100_000 });
    session.resume(50_000);
    expect(session.state.get().timer).toEqual({ endsAt: 150_000, left: 100_000 });
    session.addTime(60_000, 60_000);
    expect(session.state.get().timer!.endsAt).toBe(210_000);
    session.stopTimer();
    expect(session.state.get().timer).toBeNull();
  });

  it("shows minutes and seconds", () => {
    expect([0, 1, 999, 1000, 61_000, 245_000, 3_600_000].map(clockText)).toEqual(["0:00", "0:01", "0:01", "0:01", "1:01", "4:05", "60:00"]);
  });
});

describe("req-002-write-and-vote: private writing", () => {
  it("covers new notes of others, and shows them all at the end", () => {
    const a = createHarness();
    const [mine, theirs] = [new BoardSession(doc, null, "me"), new BoardSession(doc, null, "other")];
    mine.setPrivate(true);
    a.editor.author = theirs.author;
    a.editor.doubleClick({ x: 0, y: 0 });
    a.textarea()!.value = "secret";
    a.textarea()!.fire("input");
    a.textarea()!.fire("blur");
    const [note] = a.items() as [BoardItem];
    expect(mine.mask(note)).toMatchObject({ text: HIDDEN_TEXT, locked: true, x: note.x });
    expect(theirs.mask(note)).toBe(note);
    const old = { ...note, by: "" };
    const empty = { ...note, text: "" } as BoardItem;
    expect([mine.mask(old), mine.mask(empty)]).toEqual([old, empty]);
    mine.setPrivate(false);
    expect(mine.mask(note)).toBe(note);
  });

  it("marks a paste, but no template", () => {
    const h = createHarness();
    const id = addItem(h.doc, { kind: "note", x: 0, y: 0, text: "A" });
    h.editor.author = "round_me";
    h.editor.select([id]);
    h.key("d", { ctrlKey: true });
    expect(h.items().map(({ by }) => by)).toEqual(["", "round_me"]);
    h.editor.insertTemplate([h.item(id)]);
    expect(h.items().map(({ by }) => by)).toEqual(["", "round_me", ""]);
  });
});

describe("req-002-write-and-vote: votes", () => {
  const add = (item: Parameters<typeof addItem>[1]) => {
    const id = addItem(doc, item);
    session.setItems(listItems(doc));
    return session.item(id)!;
  };

  it("takes a press on a note as a dot, and leaves the rest alone", () => {
    const note = add({ kind: "note", x: 0, y: 0 });
    const shape = add({ kind: "shape", x: 0, y: 0, w: 9, h: 9 });
    expect(session.vote(note)).toBe(false);
    session.startVote(2);
    expect([session.vote(note), session.vote(note), session.vote(note), session.vote(shape)]).toEqual([true, true, true, false]);
    expect([session.dotsLeft, session.state.get().mine.get(note.id)]).toEqual([0, 2]);
    session.vote(note, -1);
    expect(session.dotsLeft).toBe(1);
    session.endVote();
    expect(session.vote(note)).toBe(false);
    expect(session.results).toEqual([[note, 1]]);
    session.clearVote();
    expect([session.dotsLeft, session.results]).toEqual([0, []]);
  });

  it("puts the most wanted first, and drops a note that went", () => {
    const [a, b] = [add({ kind: "note", x: 0, y: 0 }), add({ kind: "note", x: 500, y: 0 })];
    session.startVote(3);
    session.vote(a);
    session.vote(b);
    session.vote(b);
    expect(session.results.map(([item, dots]) => [item.id, dots])).toEqual([[b.id, 2], [a.id, 1]]);
    session.setItems([a]);
    expect([session.results.length, session.dotsLeft]).toEqual([1, 2]);
  });

  it("is about notes and shapes with words", () => {
    const box = { x: 0, y: 0, w: 90, h: 90 };
    const items = [add({ kind: "note", ...box }), add({ kind: "shape", ...box, text: "x" }), add({ kind: "shape", ...box, text: " " }), add({ kind: "text", ...box, text: "x" })];
    expect(items.map(canVoteOn)).toEqual([true, true, false, false]);
  });

  it("neither selects nor opens a note on two quick presses", () => {
    const h = createHarness();
    addItem(h.doc, { kind: "note", x: 0, y: 0, w: 100, h: 100 });
    const picked = vi.fn(() => true);
    h.editor.onPick = picked;
    h.drag([[50, 50]]);
    h.editor.doubleClick({ x: 50, y: 50 });
    expect([picked.mock.calls.length, h.selected().length, h.textarea()]).toEqual([1, 0, null]);
    picked.mockReturnValue(false);
    h.drag([[50, 50]]);
    h.editor.doubleClick({ x: 50, y: 50 });
    expect([h.selected().length, h.textarea() !== null]).toEqual([1, true]);
  });
});

describe("the id of a guest", () => {
  it("lasts as long as the tab", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
    expect([guestId(() => store, () => "a"), guestId(() => store, () => "b")]).toEqual(["a", "a"]);
  });

  it("works where the browser refuses storage", () => {
    const refuse = () => {
      throw new Error("no");
    };
    expect(guestId(refuse, () => "a")).toBe("a");
  });
});
