import { addItem, stampPresence } from "board-model";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardSession as Session } from "./board-session.ts";
import { CursorLayer, NOBODY, type Peer } from "./cursors.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { HAND_REACH, HighFives, RAISED_HAND } from "./high-five.ts";
import { mount } from "./hook-runtime.ts";
import { KeptChoice, pointerChoice, volumeChoice } from "./kept-choice.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { BoardSession } = await import("./board-session.ts");
const { SessionBar } = await import("./SessionBar.tsx");
const { DECKS, OPENERS } = await import("./SessionPanel.tsx");
const { AppSettings } = await import("./AppSettings.tsx");

let h: Harness;
beforeEach(() => (h = createHarness()));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Two people on one board, each with their own session. */
function start() {
  const states = new Map<number, unknown>();
  const listeners = new Set<() => void>();
  const awareness = (clientID: number) => ({ clientID, getStates: () => states, on: (_: "change", run: () => void) => void listeners.add(run), off: (_: "change", run: () => void) => void listeners.delete(run) });
  const [me, other] = [new BoardSession(h.doc, awareness(1), "me"), new BoardSession(h.doc, awareness(2), "ada")];
  me.myName = "Me";
  states.set(1, stampPresence({ cursor: null }, { id: "me", name: "Me" }));
  states.set(2, stampPresence({ cursor: null }, { id: "ada", name: "Ada" }));
  for (const run of listeners) run();
  const onTimeUp = vi.fn();
  const bar = mount(createElement(SessionBar, { session: me, editor: h.editor, onTimeUp }));
  const field = (name: string, value: string) => (bar.named(name)?.["onChange"] as (e: object) => void)({ target: { value } });
  return { me, other, bar, field, onTimeUp };
}
const say = (bar: ReturnType<typeof start>["bar"], words: string) => (bar.saying("button", words)?.["onClick"] as () => void)();
const frame = (x: number, text: string, w = 400) => addItem(h.doc, { kind: "frame", x, y: 0, w, h: 300, text });
const load = (session: Session) => session.setItems(h.items());

describe("REQ-001: polls and estimates (ADR-0145)", () => {
  it("a person asks, others answer, and the answers show once the poll ends", () => {
    const { other, bar, field } = start();
    bar.click("session-toggle");
    expect(bar.named("poll-start")?.["disabled"]).toBe(true);
    field("poll-question", "Ship it?");
    field("poll-choices", "Yes\n\n No \nLater");
    bar.click("poll-start");
    expect([bar.text().includes("One poll runs at a time"), bar.has("poll-question")]).toEqual([true, false]);
    bar.click("session-toggle");
    other.answer(["No"]);
    expect([bar.text().includes("1 person answered. Others see"), bar.has("poll-result")]).toEqual([true, false]);
    say(bar, "Yes");
    say(bar, "No");
    expect(other.state.get().result.counts).toEqual([["Yes", 0], ["No", 2], ["Later", 0]]);
    say(bar, "No");
    expect(other.state.get().result.people).toBe(1);
    say(bar, "Later");
    expect(bar.text()).toContain("2 people answered");
    bar.click("poll-end");
    expect(bar.text()).toContain("Yes0No1Later1");
    bar.click("poll-keep");
    expect(h.items()).toMatchObject([{ kind: "table", cells: "Ship it?\tAnswers\nYes\t0\nNo\t1\nLater\t1" }]);
    bar.click("poll-clear");
    expect(bar.has("poll")).toBe(false);
  });

  it("several answers add up, and a deck makes an estimate with an average", () => {
    const { me, other, bar, field } = start();
    bar.click("session-toggle");
    field("poll-question", "How big?");
    field("poll-kind", "many");
    say(bar, "Points");
    bar.click("poll-start");
    bar.click("session-toggle");
    expect(me.state.get().poll?.choices).toEqual(DECKS[0]![1]);
    say(bar, "3");
    say(bar, "5");
    say(bar, "?");
    say(bar, "?");
    other.answer(["13"]);
    expect(me.state.get().result.mine).toEqual(["3", "5"]);
    bar.click("poll-end");
    expect(bar.text()).toContain("The average is 7, from 3 to 13.");
    me.clearPoll();
    me.ask({ kind: "one", question: "q", choices: ["1", "2"] });
    me.answer(["2"]);
    bar.click("poll-end");
    expect(bar.text()).toContain("Everyone who gave a number said 2.");
  });

  it("own words grow with their count, and a person takes one back", () => {
    const { me, other, bar, field } = start();
    bar.click("session-toggle");
    bar.click("poll-opener");
    expect(bar.named("poll-question")?.["value"]).toBe(OPENERS[0]);
    bar.click("poll-opener");
    expect(bar.named("poll-question")?.["value"]).toBe(OPENERS[1]);
    bar.click("poll-start");
    const add = (words: string) => {
      field("poll-words", words);
      (bar.all((_, type) => type === "form")[0]?.["onSubmit"] as (e: object) => void)({ preventDefault: () => {} });
    };
    add("calm");
    add("busy");
    expect(bar.named("poll-words")?.["placeholder"]).toBe("One more answer");
    add("odd");
    expect(bar.has("poll-words")).toBe(false);
    bar.click("Take back busy");
    other.answer(["Calm"]);
    expect(me.state.get().result.mine).toEqual(["calm", "odd"]);
    bar.click("poll-end");
    expect(bar.all((_, type) => type === "li").map((li) => (li["style"] as { fontSize: number }).fontSize)).toEqual([32, 14]);
  });

  it("a viewer sees the question and the result, and gives no answer", () => {
    const { me, other, bar } = start();
    me.ask({ kind: "one", question: "q", choices: ["a", "b"] });
    h.editor.setReadOnly(true);
    me.setReadOnly(true);
    me.answer(["a"]);
    expect([bar.has("poll"), bar.has("poll-end"), bar.saying("button", "a"), me.state.get().result.people]).toEqual([true, false, undefined, 0]);
    other.endPoll();
    expect([bar.text().includes("Nobody answered."), bar.has("poll-clear")]).toEqual([true, false]);
  });
});

describe("REQ-002: turns and groups (ADR-0145)", () => {
  it("everyone here gets one turn", () => {
    const { me, bar } = start();
    bar.click("session-toggle");
    bar.click("turns-start");
    const names = me.state.get().turns!.names;
    expect([...names].sort()).toEqual(["Ada", "Me"]);
    expect(bar.text()).toContain(`${names[0]} goes now, 1 of 2`);
    bar.click("turns-next");
    expect([bar.text().includes(`${names[1]} goes now, 2 of 2`), bar.has("Stop the turns")]).toEqual([true, false]);
    bar.click("turns-next");
    expect(bar.has("turns")).toBe(false);
    bar.click("turns-start");
    bar.click("Stop the turns");
    expect(me.state.get().turns).toBeNull();
  });

  it("the outer frames take the groups, and each page goes to its own", () => {
    const { me, other, bar } = start();
    const went: [string, string][] = [];
    me.onRoom = (id) => went.push(["me", id]);
    other.onRoom = (id) => went.push(["ada", id]);
    bar.click("session-toggle");
    expect(bar.text()).toContain("Add two frames or more");
    const one = frame(0, "Ideas");
    addItem(h.doc, { kind: "frame", x: 20, y: 40, w: 100, h: 100, text: "Inside" });
    const two = frame(1000, "");
    load(me);
    expect(h.editor.outerFrames().map(({ id }) => id)).toEqual([one, two]);
    other.lead(true);
    bar.click("rooms-start");
    expect([me.state.get().following, me.state.get().leader]).toEqual([0, 0]);
    expect(went.map(([, id]) => id).sort()).toEqual([one, two].sort());
    expect(new Set([me.state.get().room, other.state.get().room]).size).toBe(2);
    expect(bar.text()).toContain(`Your group works in ${me.state.get().room === one ? "Ideas" : "a frame without a name"}`);
    went.length = 0;
    me.setMusic("calm");
    expect(went).toEqual([]);
    say(bar, "Show it");
    expect(went).toEqual([["me", me.state.get().room]]);
    bar.click("rooms-end");
    expect([me.state.get().room, me.leads, other.state.get().following]).toEqual(["", true, 1]);
    me.goToRoom();
    expect(went).toHaveLength(1);
  });

  it("selected frames come before all frames", () => {
    const { bar } = start();
    const ids = [frame(0, "a"), frame(500, "b"), frame(1000, "c")];
    h.editor.select(ids.slice(0, 2));
    bar.click("session-toggle");
    expect(bar.text()).toContain("Split everyone over 2 frames");
    h.editor.select(ids.slice(0, 1));
    expect(bar.text()).toContain("Split everyone over 3 frames");
  });
});

describe("REQ-003: hidden names and pointers (ADR-0145)", () => {
  it("notes lose their names for as long as the group wants", () => {
    const { me, bar } = start();
    addItem(h.doc, { kind: "note", x: 0, y: 0, text: "a", author: "Ada" });
    const [note] = h.items();
    expect(me.mask(note!)).toBe(note);
    bar.click("session-toggle");
    bar.click("nameless-toggle");
    expect([me.mask(note!), bar.has("nameless-note")]).toEqual([{ ...note, author: "" }, true]);
    bar.click("nameless-toggle");
    expect(me.mask(note!)).toBe(note);
  });

  it("the layer draws nobody's name, and hides pointers that say nothing", () => {
    const layer = new CursorLayer(null as unknown as HTMLElement);
    const drawn: (Peer | undefined)[] = [];
    Object.assign(layer, { drawPointer: (_: number, peer: Peer) => drawn.push(peer), drawArea: () => {} });
    const peers = new Map<number, Peer>([[2, { clientId: 2, id: "a", name: "Ada", colour: "#d62828", cursor: { x: 0, y: 0 } }]]);
    layer.render(peers, { x: 0, y: 0, zoom: 1 });
    layer.look = { nameless: true, pointers: true };
    layer.render(peers, { x: 0, y: 0, zoom: 1 });
    expect(drawn).toMatchObject([{ name: "Ada", colour: "#d62828" }, NOBODY]);
  });

  it("the browser keeps a choice, and ignores one that it doesn't know", () => {
    const kept = new Map<string, string>();
    const open = () => new KeptChoice("k", ["a", "b"], "a", () => ({ getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) }));
    open().choose("b");
    expect(open().state.get().value).toBe("b");
    kept.set("k", "z");
    expect(open().state.get().value).toBe("a");
    const broken = new KeptChoice("k", ["a", "b"], "a", () => {
      throw new Error("no storage");
    });
    broken.choose("b");
    expect(broken.state.get().value).toBe("b");
    vi.stubGlobal("document", { documentElement: { dataset: {} }, querySelectorAll: () => [] });
    vi.stubGlobal("window", { addEventListener: () => {} });
    const page = mount(createElement(AppSettings));
    (page.named("show-pointers")?.["onChange"] as (e: object) => void)({ target: { checked: false } });
    expect([pointerChoice().state.get().value, page.named("show-pointers")?.["checked"]]).toEqual(["hidden", false]);
    (page.named("show-pointers")?.["onChange"] as (e: object) => void)({ target: { checked: true } });
    expect(pointerChoice().state.get().value).toBe("shown");
  });
});

describe("REQ-004: music and high fives (ADR-0145)", () => {
  it("everyone hears the same music, each as loud as they like", () => {
    const { me, other, bar, field } = start();
    bar.click("session-toggle");
    bar.click("music-focus");
    expect(other.state.get().music).toBe("focus");
    field("volume", "0");
    expect(volumeChoice().state.get().value).toBe("0");
    bar.click("music-none");
    expect([me.state.get().music, bar.has("music")]).toEqual(["", false]);
  });

  it("the sound comes once at the end of a timer, and not on a page that opens later", () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { me, bar, onTimeUp } = start();
    me.startTimer(1000);
    bar.text();
    vi.advanceTimersByTime(900);
    bar.text();
    expect(onTimeUp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    bar.text();
    bar.text();
    expect(onTimeUp).toHaveBeenCalledOnce();
    const late = vi.fn();
    mount(createElement(SessionBar, { session: me, editor: h.editor, onTimeUp: late })).text();
    expect(late).not.toHaveBeenCalled();
  });

  it("two hands that meet make one high five for each time that they go up", () => {
    const met: object[] = [];
    const fives = new HighFives((at) => met.push(at));
    const hand = (id: number, x: number, at = 1, stamp = RAISED_HAND) => ({ id, at: { x, y: 0 }, reaction: { stamp, at } });
    fives.check([hand(1, 0)]);
    fives.check([hand(1, 0), hand(2, HAND_REACH + 1), hand(3, 10, 1, "👍"), { id: 4, at: null, reaction: { stamp: RAISED_HAND, at: 1 } }, { id: 5, at: { x: 0, y: 0 }, reaction: null }]);
    expect(met).toEqual([]);
    fives.check([hand(1, 0), hand(2, 100)]);
    fives.check([hand(2, 90), hand(1, 0)]);
    expect(met).toEqual([{ x: 50, y: 0 }]);
    fives.check([hand(1, 0), hand(2, 100, 2)]);
    expect(met).toHaveLength(2);
  });
});
