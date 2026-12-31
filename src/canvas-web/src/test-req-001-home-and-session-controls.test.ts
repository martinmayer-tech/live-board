import { addItem, readTitle, setTitle, stampPresence, type BoardItem, type NewItem } from "board-model";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardComments } from "./board-comments.ts";
import type { BoardEntry } from "./board-list.ts";
import { BoardSession, type Awareness } from "./board-session.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { takeTemplate } from "./new-board.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));

const address = { hash: "" };
vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 800 });
vi.stubGlobal("location", address);
const { Comments } = await import("./Comments.tsx");
const { SessionBar } = await import("./SessionBar.tsx");
const { BoardTitle } = await import("./BoardTitle.tsx");
const { HomePage } = await import("./HomePage.tsx");

let h: Harness;
beforeEach(() => {
  h = createHarness();
  // The harness brings a document of its own, for the text field.
  Object.assign(document, { title: "" });
});
afterEach(() => vi.useRealTimers());
const add = (item: Partial<NewItem> & { kind: BoardItem["kind"] }) => addItem(h.doc, { x: 0, y: 0, w: 100, h: 100, ...item } as NewItem);
const call = (props: Record<string, unknown> | undefined, handler: string, event: object = {}) => (props?.[handler] as (e: unknown) => void)(event);
const key = (name: string, more: object = {}) => ({ key: name, shiftKey: false, nativeEvent: { isComposing: false }, preventDefault: () => {}, ...more });

describe("req-001-home-and-session-controls: comments", () => {
  const ada = { id: "ada", name: "Ada Lovelace" };
  function start(me = ada) {
    const comments = new BoardComments(h.doc, me);
    return { comments, view: mount(createElement(Comments, { comments, editor: h.editor })) };
  }
  const write = (view: ReturnType<typeof mount>, text: string) => {
    call(view.named("comment-text"), "onChange", { target: { value: text } });
    call(view.named("comment-text"), "onKeyDown", key("Enter"));
  };

  it("a person starts a thread, answers, resolves it, and opens it again", () => {
    const { comments, view } = start();
    comments.begin({ x: 40, y: 50 }, undefined);
    expect([view.has("New comment"), view.has("pin")]).toEqual([true, false]);
    expect(view.named("comment-send")?.["disabled"]).toBe(true);
    call(view.named("comment-text"), "onChange", { target: { value: "Why red?" } });
    for (const event of [key("a"), key("Enter", { shiftKey: true }), key("Enter", { nativeEvent: { isComposing: true } })]) call(view.named("comment-text"), "onKeyDown", event);
    expect(view.has("pin")).toBe(false);
    view.click("comment-send");
    expect(view.named("pin")).toMatchObject({ style: { left: 40, top: 50 }, "aria-label": "Comment from Ada Lovelace: Why red?" });
    write(view, "Or blue");
    expect(view.all((props) => props["data-testid"] === "message")).toHaveLength(2);
    expect(view.named("comments-toggle")?.["aria-label"]).toBe("Comments (1 open)");
    view.click("thread-resolve");
    expect([view.has("pin"), view.has("thread")]).toEqual([false, false]);
    view.click("comments-toggle");
    expect(view.text()).toContain("No comments yet. Press C");
    const box = view.all((props) => props["type"] === "checkbox")[0];
    call(box, "onChange", { target: { checked: true } });
    expect(view.named("pin")?.["className"]).toBe("pin resolved");
    view.click("pin");
    view.click("thread-resolve");
    expect(view.named("pin")?.["className"]).toBe("pin");
  });

  it("the list goes to a thread, and a person deletes only their own messages", () => {
    const first = start();
    first.comments.begin({ x: 5000, y: 5000 }, undefined);
    write(first.view, "Far away");
    const { comments, view } = start({ id: "bob", name: "Bob" });
    view.click("comments-toggle");
    const row = view.all((props, type) => type === "button" && !props["data-testid"] && !props["aria-label"])[0];
    call(row, "onClick");
    expect(h.camera().x).toBeGreaterThan(4000);
    expect(view.has("Delete this message")).toBe(false);
    write(view, "Seen");
    view.click("Delete this message");
    expect(view.all((props) => props["data-testid"] === "message")).toHaveLength(1);
    call(view.named("thread"), "onKeyDown", key("Escape"));
    expect(view.has("thread")).toBe(false);
    view.click("Close the list");
    expect(view.has("thread-list")).toBe(false);
    view.click("pin");
    view.click("Delete the thread");
    expect(comments.state.get().threads).toEqual([]);
  });

  it("a thread opens to the left of a pin at the right edge, and a second press closes it", () => {
    const { comments, view } = start();
    comments.begin({ x: 1200, y: 790 }, undefined);
    write(view, "Edge");
    expect(view.named("thread")?.["style"]).toEqual({ left: 844, top: 412 });
    view.click("pin");
    expect(view.has("thread")).toBe(false);
  });

  it("a viewer reads threads and writes none", () => {
    const { comments, view } = start();
    comments.begin({ x: 0, y: 0 }, undefined);
    write(view, "Read me");
    h.editor.setReadOnly(true);
    expect(view.text()).toContain("Read me");
    expect(["comment-text", "thread-resolve", "Delete the thread", "Delete this message"].filter(view.has)).toEqual([]);
  });
});

describe("req-001-home-and-session-controls: the session", () => {
  function start() {
    const states = new Map<number, Record<string, unknown>>();
    const listeners = new Set<() => void>();
    const awareness: Awareness = { clientID: 1, getStates: () => states, on: (_, listener) => void listeners.add(listener), off: (_, listener) => void listeners.delete(listener) };
    const session = new BoardSession(h.doc, awareness, "me");
    const join = (clientId: number, name: string) => {
      states.set(clientId, { ...stampPresence({ cursor: null }, { id: name, name }) });
      for (const listener of listeners) listener();
    };
    return { session, join, awareness, bar: mount(createElement(SessionBar, { session, editor: h.editor }, "Board name")) };
  }

  it("a timer runs, pauses, goes on, gets time, and ends", () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { bar } = start();
    const clock = () => bar.named("Time left")?.["children"];
    bar.click("session-toggle");
    bar.click("timer-3");
    expect(clock()).toBe("3:00");
    vi.advanceTimersByTime(60_000);
    expect(clock()).toBe("2:00");
    bar.click("Pause");
    vi.advanceTimersByTime(60_000);
    expect(clock()).toBe("2:00");
    call(bar.saying("button", "+1 min"), "onClick");
    expect([clock(), bar.has("Go on")]).toEqual(["3:00", true]);
    bar.click("Go on");
    expect(clock()).toBe("3:00");
    vi.advanceTimersByTime(180_000);
    expect([clock(), bar.text().includes("Time is up"), bar.has("Pause")]).toEqual(["0:00", true, false]);
    bar.click("Stop the timer");
    expect(bar.has("timer")).toBe(false);
  });

  it("a vote counts dots and lists the result, and a result shows its item", () => {
    const { session, bar } = start();
    const [plain, best] = [add({ kind: "note", text: "Plain" } as never), add({ kind: "note", x: 3000, text: "Best" } as never)];
    session.setItems(h.items());
    bar.click("session-toggle");
    const dots = () => bar.all((props) => props["type"] === "number")[0];
    call(dots(), "onChange", { target: { value: "99" } });
    expect(dots()?.["value"]).toBe(20);
    call(dots(), "onChange", { target: { value: "" } });
    expect(dots()?.["value"]).toBe(1);
    call(dots(), "onChange", { target: { value: "3" } });
    bar.click("vote-start");
    expect(bar.text()).toContain("Dots left: 3");
    for (const id of [plain, best, best]) session.vote(h.item(id));
    expect(bar.text()).toContain("No dots left");
    bar.click("vote-end");
    const results = bar.all((props, type) => type === "li" && props["children"] !== undefined).map((li) => JSON.stringify(li["children"]));
    expect([results.length, results[0]?.includes("Best"), results[1]?.includes("Plain")]).toEqual([2, true, true]);
    call(bar.saying("button", "Best"), "onClick");
    expect([h.selected(), h.camera().x > 1000]).toEqual([[best], true]);
    bar.click("vote-clear");
    bar.click("vote-start");
    bar.click("vote-end");
    expect(bar.text()).toContain("Nobody voted.");
  });

  it("people follow each other, and a leader brings everyone along", () => {
    const { session, join, bar, awareness } = start();
    expect([bar.has("people"), bar.text().startsWith("Board name")]).toEqual([false, true]);
    ["Ada Lovelace", "Bob", "Cy", "Di", "Ed", "Flo", "Gus"].forEach((name, i) => join(100 + i, name));
    expect(bar.text()).toContain("+2");
    bar.click("Follow Ada Lovelace");
    expect(bar.text()).toContain("Following Ada Lovelace. Move the board to stop");
    bar.click("Stop following Ada Lovelace");
    expect(bar.has("following-note")).toBe(false);
    bar.click("session-toggle");
    bar.click("private-toggle");
    expect(bar.has("private-note")).toBe(true);
    bar.click("private-toggle");
    expect(bar.has("private-note")).toBe(false);
    bar.click("lead-toggle");
    expect([session.leads, session.state.get().leader]).toEqual([true, awareness.clientID]);
    bar.click("lead-toggle");
    expect(session.leads).toBe(false);
  });

  it("a viewer sees the timer and the people, and runs nothing", () => {
    const { session, join, bar } = start();
    join(7, "Ada");
    session.startTimer(60_000);
    session.startVote(3);
    h.editor.setReadOnly(true);
    expect(["view-only", "timer", "people", "session-toggle", "Pause", "Stop the timer", "vote-note"].filter(bar.has)).toEqual(["view-only", "timer", "people"]);
  });
});

describe("req-001-home-and-session-controls: the board name", () => {
  it("a person names the board with Enter, and Escape keeps the old name", () => {
    const names: string[] = [];
    const bar = mount(createElement(BoardTitle, { doc: h.doc, readOnly: false, onTitle: (title) => void names.push(title) }));
    const type = (value: string, press: string) => {
      call(bar.named("board-title"), "onChange", { target: { value } });
      call(bar.named("board-title"), "onKeyDown", key(press));
      return bar.named("board-title")?.["value"];
    };
    expect([bar.named("board-title")?.["value"], document.title]).toEqual(["", "Live Board"]);
    expect(type("Launch plan", "Enter")).toBe("Launch plan");
    expect(type("Oops", "Escape")).toBe("Launch plan");
    call(bar.named("board-title"), "onBlur");
    expect([readTitle(h.doc), document.title, names]).toEqual(["Launch plan", "Launch plan - Live Board", ["", "Launch plan"]]);
  });

  it("a viewer reads the name", () => {
    const bar = mount(createElement(BoardTitle, { doc: h.doc, readOnly: true, onTitle: undefined }));
    expect(bar.text()).toBe("Untitled board");
    setTitle(h.doc, "Theirs");
    expect([bar.text(), bar.has("Board name")]).toEqual(["Theirs", false]);
  });
});

describe("req-001-home-and-session-controls: the home page", () => {
  const boards: BoardEntry[] = [
    { id: "a-1", title: "Launch plan", role: "owner", at: Date.now() },
    { id: "b-2", title: "", role: "viewer", at: 0 },
  ];
  const open = async (load: () => Promise<BoardEntry[]>, remove: (board: BoardEntry) => Promise<void> = () => Promise.resolve()) => {
    const home = mount(createElement(HomePage, { load, remove }));
    home.text();
    await new Promise((resolve) => setTimeout(resolve, 0));
    return home;
  };

  it("lists the boards, and a search finds one", async () => {
    const home = await open(() => Promise.resolve(boards));
    const cards = () => home.all((props) => props["data-testid"] === "board-card").map((props) => props["href"]);
    expect(cards()).toEqual(["#a-1", "#b-2"]);
    expect(["Owner", "now", "Untitled board", "View only", "Nothing on it yet"].filter((words) => !home.text().includes(words))).toEqual([]);
    const search = (value: string) => call(home.named("Search your boards"), "onChange", { target: { value } });
    search("launch");
    expect(cards()).toEqual(["#a-1"]);
    search("nowhere");
    expect(home.text()).toContain("No board matches.");
  });

  it("0000143 REQ-001 AC-1 to AC-3: asks before a board goes, and keeps it after a failure", async () => {
    const local = { id: "c-3", title: "Local", at: 5 };
    const remove = vi.fn<(board: BoardEntry) => Promise<void>>().mockRejectedValueOnce(new Error("down")).mockResolvedValue();
    const home = await open(() => Promise.resolve([...boards, local]), remove);
    const buttons = () => home.all((props) => props["data-testid"] === "board-remove");
    expect(buttons().map((props) => props["title"])).toEqual(["Delete", "Leave", "Forget"]);
    call(buttons()[0], "onClick");
    expect(home.text()).toContain("Delete this board for everyone?");
    home.click("board-remove-no");
    expect([remove.mock.calls.length, buttons().length]).toEqual([0, 3]);
    call(buttons()[0], "onClick");
    home.click("board-remove-yes");
    await vi.waitFor(() => expect(home.text()).toContain("That didn't work."));
    home.click("board-remove-yes");
    await vi.waitFor(() => expect(home.all((props) => props["data-testid"] === "board-card")).toHaveLength(2));
    expect(remove).toHaveBeenLastCalledWith(boards[0]);
  });

  it("says when there are no boards, and loads again after a failure", async () => {
    const load = vi.fn<() => Promise<BoardEntry[]>>().mockRejectedValueOnce(new Error("down")).mockResolvedValue([]);
    const home = await open(load);
    expect(home.text()).toContain("Your boards didn't load.");
    call(home.saying("button", "Try again"), "onClick");
    expect(home.text()).toContain("Loading your boards");
    await vi.waitFor(() => expect(home.text()).toContain("You have no boards yet."));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("starts a blank board, or one from a template", async () => {
    const home = await open(() => Promise.resolve([]));
    home.click("new-board");
    const blank = address.hash;
    expect([/^#?[a-z0-9-]+$/.test(blank), takeTemplate(`board:${blank.replace("#", "")}`)]).toEqual([true, undefined]);
    home.click("all-templates");
    home.click("template-kanban");
    expect(address.hash).not.toBe(blank);
    const board = `board:${address.hash.replace("#", "")}`;
    expect([takeTemplate(board)?.id, takeTemplate(board)]).toEqual(["kanban", undefined]);
  });
});
