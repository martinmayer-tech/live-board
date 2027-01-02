import { addItem, stampPresence, updateItems } from "board-model";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Store } from "./board-state.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import type { FrameItem } from "./item-shape.ts";
import { framesInOrder, slideBeside, slidePlace, slidePoint, stepsAfterMove } from "./prototype.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
vi.mock("react-dom", () => ({ createPortal: (node: unknown) => node }));
const { Player } = await import("./Player.tsx");
const { TalkScreen } = await import("./TalkScreen.tsx");
const { SessionBar } = await import("./SessionBar.tsx");
const { PresentPanel } = await import("./PresentPanel.tsx");
const { BoardSession } = await import("./board-session.ts");

let h: Harness;
beforeEach(() => (h = createHarness()));
afterEach(() => vi.unstubAllGlobals());

const frame = (x: number, text: string, more: object = {}) => addItem(h.doc, { kind: "frame", x, y: 0, w: 400, h: 300, text, ...more });
const frames = () => framesInOrder(h.items());
const names = () => frames().map(({ text }) => text);
const pictures = { state: new Store({ loaded: 0 }), addressOf: () => undefined } as unknown as BoardPictures;
const walks = { state: new Store({ walks: [], doing: "nothing", at: 0, walk: null, hears: false, notice: "" }), load: () => Promise.resolve() } as never;

describe("0000162 REQ-001: the order of the slides", () => {
  it("AC-1 and AC-3: a move gives each frame a place, and new frames go last", () => {
    const [a, b] = [frame(0, "A"), frame(500, "B"), frame(1000, "C")];
    expect(names()).toEqual(["A", "B", "C"]);
    expect(stepsAfterMove(frames(), b, -1)).toEqual(new Map([[b, { step: 1 }], [a, { step: 2 }], [frames()[2]?.id, { step: 3 }]]));
    h.editor.change(stepsAfterMove(frames(), b, -1));
    expect(names()).toEqual(["B", "A", "C"]);
    frame(-500, "D");
    expect(names()).toEqual(["B", "A", "C", "D"]);
    expect([stepsAfterMove(frames(), b, -1).size, stepsAfterMove(frames(), "gone", 1).size]).toEqual([0, 0]);
    h.editor.undo();
    h.editor.undo();
    expect(names()).toEqual(["A", "B", "C"]);
  });

  it("AC-3: a hidden slide stays out, and counts for nothing", () => {
    frame(0, "A", { skip: true });
    frame(500, "B");
    frame(1000, "C", { skip: true });
    frame(1500, "D");
    const all = frames();
    const beside = (at: number, by: 1 | -1) => slideBeside(all, at, by)?.text;
    expect([beside(0, 1), beside(1, 1), beside(3, -1), beside(1, -1), beside(3, 1), beside(-1, -1)]).toEqual(["B", "D", "B", undefined, undefined, undefined]);
    expect(all.map((each) => slidePlace(all, each))).toEqual(["hidden", "1 of 2", "hidden", "2 of 2"]);
  });

  it("REQ-002 AC-2: the pointer lies on the board, and nowhere beside the slide", () => {
    const at = (clientX: number, clientY: number) => slidePoint({ x: 100, y: 50, w: 200, h: 100 }, { left: 10, top: 20, width: 800, height: 600 }, { clientX, clientY });
    // The slide is 4 times as large, with 100 pixels free above and below.
    expect(at(10, 120)).toEqual({ x: 100, y: 50 });
    expect(at(410, 320)).toEqual({ x: 200, y: 100 });
    expect(at(810, 520)).toEqual({ x: 300, y: 150 });
    expect([at(9, 320), at(811, 320), at(400, 119), at(400, 521)]).toEqual([null, null, null, null]);
  });
});

describe("0000162 REQ-001: the list of slides", () => {
  const open = () => {
    h.editor.showPanel("present");
    return mount(createElement(PresentPanel, { editor: h.editor, walks }));
  };

  it("AC-1: changes the place, the notes, and whether a slide plays", () => {
    const [a, b] = [frame(0, "A"), frame(500, "B")];
    const page = open();
    expect([page.named("Move A up")?.["disabled"], page.named("Move B down")?.["disabled"], page.named("Move A down")?.["disabled"]]).toEqual([true, true, false]);
    page.click("Move A down");
    expect(names()).toEqual(["B", "A"]);
    page.click("Notes of A");
    const field = () => page.named("notes-field") as { value: string; onChange: (e: object) => void; onBlur: () => void };
    field().onBlur();
    field().onChange({ target: { value: "Say hello" } });
    expect(h.item(a)).toMatchObject({ notes: "" });
    field().onBlur();
    expect(h.item(a)).toMatchObject({ notes: "Say hello" });
    page.click("slide-plays");
    expect(h.item(a)).toMatchObject({ skip: true });
    (page.saying("button", "B")?.["onClick"] as () => void)();
    expect(h.selected()).toEqual([b]);
    page.click("present-close");
    expect(page.has("present-panel")).toBe(false);
  });

  it("AC-1: a viewer reads the notes, and a locked frame stays as it is", () => {
    const id = frame(0, "A", { locked: true, notes: "Secret" });
    const page = open();
    page.click("Notes of A");
    page.click("slide-plays");
    expect([h.item(id), page.named("notes-field")?.["readOnly"]]).toMatchObject([{ skip: false }, true]);
    h.editor.setReadOnly(true);
    expect([page.has("Move A up"), page.has("walk-record"), page.has("notes-field")]).toEqual([false, false, true]);
  });

  it("tells a person without frames how to add one, and closes with Escape", () => {
    const page = open();
    expect(page.text()).toContain("Add a frame with F.");
    const press = (key: string) => (page.named("present-panel")?.["onKeyDown"] as (e: object) => void)({ key });
    press("a");
    expect(page.has("present-panel")).toBe(true);
    press("Escape");
    expect(page.has("present-panel")).toBe(false);
  });
});

/** Two people on one board, each with their own session. */
function two() {
  const states = new Map<number, unknown>();
  const listeners = new Set<() => void>();
  const awareness = (clientID: number) => ({ clientID, getStates: () => states, on: (_: "change", run: () => void) => void listeners.add(run), off: (_: "change", run: () => void) => void listeners.delete(run) });
  const [me, ada] = [new BoardSession(h.doc, awareness(1), "me"), new BoardSession(h.doc, awareness(2), "ada")];
  const meet = (ids: [number, string][]) => {
    states.clear();
    for (const [id, name] of ids) states.set(id, stampPresence({ cursor: null }, { id: name, name }));
    for (const run of listeners) run();
  };
  meet([[1, "Me"], [2, "Ada"]]);
  return { me, ada, meet };
}

describe("0000162 REQ-002: a talk for everyone", () => {
  const player = (session: InstanceType<typeof BoardSession>, onClose = vi.fn()) => {
    const point = vi.fn();
    return { page: mount(createElement(Player, { editor: h.editor, pictures, stage: { session, point }, onClose })), point, onClose };
  };
  const place = (page: ReturnType<typeof mount>) => page.named("player-place")?.["children"];

  it("AC-1 and AC-3: every page shows the slide, and a person leaves and comes back", () => {
    const [a, b] = [frame(0, "A"), frame(500, "B")];
    const { me, ada } = two();
    const { page } = player(me);
    page.click("player-everyone");
    page.text();
    expect(ada.state.get()).toMatchObject({ talk: { by: 1, frame: a }, watching: true });
    expect([ada.presenter?.name, me.presenter, me.presents, me.state.get().watching]).toEqual(["Me", undefined, true, false]);
    const peers = { all: new Map([[1, { cursor: { x: 510, y: 20 } }]]), subscribe: () => () => undefined } as never;
    const screen = mount(createElement(TalkScreen, { editor: h.editor, pictures, session: ada, peers }));
    const bar = mount(createElement(SessionBar, { session: ada, editor: h.editor }));
    expect([screen.text().includes("Me presents: A (1 of 2)"), screen.has("laser"), bar.has("talk-note")]).toEqual([true, true, false]);
    page.click("player-next");
    page.text();
    expect(ada.state.get().talk).toEqual({ by: 1, frame: b });
    screen.click("talk-leave");
    expect([screen.has("talk-screen"), bar.has("talk-note")]).toEqual([false, true]);
    page.click("player-previous");
    page.text();
    expect(screen.has("talk-screen")).toBe(false);
    bar.click("talk-join");
    expect(screen.has("talk-screen")).toBe(true);
    h.editor.select([a]);
    h.editor.deleteSelected();
    expect(screen.text()).toContain("This slide is no longer on the board.");
    page.text();
    page.click("player-everyone");
    expect([ada.state.get().talk, ada.state.get().watching, screen.has("talk-screen")]).toEqual([null, false, false]);
  });

  it("AC-1: nobody ends the talk of someone else, and a talk without its presenter shows nothing", () => {
    const a = frame(0, "A");
    const { me, ada, meet } = two();
    me.present(a);
    ada.present("");
    expect(me.presents).toBe(true);
    meet([[2, "Ada"]]);
    expect(ada.presenter).toBeUndefined();
    me.setReadOnly(true);
    me.present("");
    expect(ada.state.get().talk).not.toBeNull();
    me.setReadOnly(false);
    ada.present(a);
    expect([me.presents, me.state.get().watching]).toEqual([false, true]);
  });

  it("AC-2: the pointer goes to the others while this person presents, and the red light shows here", () => {
    frame(0, "A");
    const { me } = two();
    const { page, point } = player(me);
    const move = (clientX: number) => (page.named("player-screen")?.["onPointerMove"] as (e: object) => void)({ clientX, clientY: 10, currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 }) } });
    move(10);
    expect([point.mock.calls.length, page.has("laser")]).toEqual([0, false]);
    page.click("player-everyone");
    move(20);
    expect(point).toHaveBeenLastCalledWith({ x: 20, y: 10 });
    (page.named("player")?.["onKeyDown"] as (e: object) => void)({ key: "l", preventDefault: () => undefined });
    move(30);
    expect(page.has("laser")).toBe(true);
    (page.named("player-screen")?.["onPointerLeave"] as () => void)();
    expect([point.mock.calls.at(-1), page.has("laser")]).toEqual([[null], false]);
  });

  it("REQ-001 AC-3: starts with the first slide that plays, and a viewer shows slides to nobody", () => {
    frame(0, "A", { skip: true });
    frame(500, "B");
    h.editor.setReadOnly(true);
    const { page } = player(two().me);
    expect([String(place(page)), page.has("player-everyone")]).toEqual(["B (1 of 1)", false]);
  });
});

describe("0000162 REQ-001: the window of the speaker", () => {
  function popup() {
    const link = { href: "", getAttribute: () => "/assets/a.css" };
    return { closed: false, close: vi.fn(), document: { title: "", documentElement: { lang: "" }, head: { append: vi.fn() }, importNode: (node: unknown) => node, querySelectorAll: () => [link], body: {} }, link };
  }
  const start = (own: unknown) => {
    vi.stubGlobal("window", { open: () => own });
    vi.stubGlobal("location", { href: "https://board.test/#x" });
    vi.stubGlobal("document", { documentElement: { lang: "en-GB" }, querySelectorAll: () => ["sheet"] });
    return mount(createElement(Player, { editor: h.editor, pictures, onClose: vi.fn() }));
  };

  it("AC-2: shows the notes, the next slide, and the time", () => {
    frame(0, "A", { notes: "Say hello" });
    frame(500, "B");
    const own = popup();
    const page = start(own);
    page.click("player-notes");
    page.text();
    const words = page.text();
    expect(["A (1 of 2)", "Say hello", "Next: B", "0:00"].every((part) => words.includes(part))).toBe(true);
    expect([own.document.title, own.document.documentElement.lang, own.link.href, own.document.head.append.mock.calls]).toEqual(["Notes", "en-GB", "https://board.test/assets/a.css", [["sheet"]]]);
    page.click("player-next");
    expect([page.text().includes("This slide has no notes."), page.text().includes("This is the last slide.")]).toEqual([true, true]);
    page.click("player-notes");
    page.text();
    expect([own.close.mock.calls.length, page.has("speaker")]).toEqual([1, false]);
  });

  it("AC-2: says so when the browser blocks the window", () => {
    frame(0, "A");
    const page = start(null);
    page.click("player-notes");
    page.text();
    expect(page.text()).toContain("Your browser blocked the window");
    expect(page.named("player-notes")?.["aria-pressed"]).toBe(false);
  });

  it("AC-2: a window that the person closed ends the notes", () => {
    vi.useFakeTimers();
    frame(0, "A");
    const own = popup();
    const page = start(own);
    page.click("player-notes");
    page.text();
    own.closed = true;
    vi.advanceTimersByTime(500);
    page.text();
    expect([page.named("player-notes")?.["aria-pressed"], page.text().includes("blocked")]).toEqual([false, false]);
    vi.useRealTimers();
  });
});

it("0000162 REQ-001 AC-1: notes of a frame stay with a copy of it", () => {
  const id = frame(0, "A", { notes: "Say hello" });
  updateItems(h.doc, new Map([[id, { step: 4 }]]));
  h.editor.select([id]);
  h.editor.duplicate();
  expect(h.items().map((item) => (item as FrameItem).notes)).toEqual(["Say hello", "Say hello"]);
});
