import { addItem, listItems, startThread, updateItems, type Author } from "board-model";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { BoardComments } from "./board-comments.ts";
import { boardNameFromHash, placeFromHash, placeLink } from "./board-name.ts";
import { createNoticeClient, type Notice } from "./board-notices.ts";
import { seekPlace } from "./board-place.ts";
import { createHarness, type FakeField, type Harness } from "./editor-harness.ts";
import { fakeNotices } from "./notices-fake.ts";

const [ME, BO, BEA]: [Author, Author, Author] = [{ id: "me", name: "Ada" }, { id: "bo", name: "Bo Baker" }, { id: "bea", name: "Bea" }];
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let h: Harness;
beforeEach(() => {
  h = createHarness();
});

describe("0000164 REQ-002 AC-1: a name in the text of an object (ADR-0148)", () => {
  const people = vi.fn(() => Promise.resolve([BO, BEA]));
  const rows = () => (h.names().hidden ? [] : (h.names().children as FakeField[]).map((row) => (row.children[1] as string).trim()));
  const type = (value: string) => {
    const field = h.textarea() as FakeField;
    Object.assign(field, { value, selectionStart: value.length, selectionEnd: value.length });
    field.fire("input");
  };
  const press = (key: string, more: object = {}) => h.textarea()?.fire("keydown", { key, ...more });
  const write = async (id: string) => {
    h.editor.select([id]);
    h.editor.openText(id);
    await settle();
  };
  beforeEach(() => {
    h.editor.members = people;
    addItem(h.doc, { kind: "note", id: "n", x: 0, y: 0 });
    addItem(h.doc, { kind: "code", id: "c", x: 300, y: 0, w: 200, h: 100 });
  });

  it("offers the members after an @, and the keys pick one", async () => {
    await write("n");
    expect(rows()).toEqual([]);
    type("Ask @b");
    expect(rows()).toEqual(["Bo Baker", "Bea"]);
    press("ArrowUp");
    expect(h.textarea()?.attributes.get("aria-activedescendant")).toBe("board-name-1");
    press("ArrowDown");
    press("ArrowDown");
    press("Enter");
    expect([h.textarea()?.value, rows()]).toEqual(["Ask @Bea ", []]);
    press("Enter");
    expect([h.textarea(), h.item("n")]).toMatchObject([null, { text: "Ask @Bea ", named: "bea" }]);
  });

  it("closes the list on Escape until the next @, and a click picks a name", async () => {
    await write("n");
    type("@b");
    press("Escape");
    expect([rows(), h.textarea()?.value]).toEqual([[], "@b"]);
    type("@bo");
    expect(rows()).toEqual([]);
    type("or");
    type("or @bo");
    (h.names().children[0] as FakeField).fire("click");
    expect(h.textarea()?.value).toBe("or @Bo Baker ");
    press("Enter", { shiftKey: true });
    expect(h.textarea()).not.toBeNull();
    press("Escape");
    expect(h.item("n")).toMatchObject({ named: "bo" });
  });

  it("drops a name that left the text, and keeps one that nobody knows while an @ stays", async () => {
    updateItems(h.doc, new Map([["n", { text: "@Old @Bo Baker", named: "old bo" }]]));
    await write("n");
    type("@Old and you");
    press("Enter");
    expect(h.item("n")).toMatchObject({ named: "old" });
    await write("n");
    type("nobody");
    press("Enter");
    expect(h.item("n")).toMatchObject({ named: "" });
  });

  it("offers no names in code or to a guest", async () => {
    const before = h.names();
    await write("c");
    expect(h.names()).toBe(before);
    h.editor.closeText(true);
    h.editor.members = null;
    await write("n");
    type("@b");
    expect(rows()).toEqual([]);
  });

  it("names a person in a cell of a table", async () => {
    addItem(h.doc, { kind: "table", id: "t", x: 0, y: 300, w: 300, h: 100, cells: JSON.stringify([["a", "b"]]) });
    h.editor.select(["t"]);
    h.editor.openText("t");
    await settle();
    type("@bo");
    press("Enter");
    press("Enter");
    expect(h.item("t")).toMatchObject({ named: "bo" });
  });

  it("shows the objects that remain", () => {
    expect(h.editor.showAll(["gone"])).toBe(false);
    expect([h.editor.showAll(["gone", "n", "c"]), h.selected().sort()]).toEqual([true, ["c", "n"]]);
  });
});

describe("0000164 REQ-004: a link to an object or a comment", () => {
  it("AC-1: the address names the board and the object", () => {
    const link = placeLink("https://live.test/app?x=1#old", "board:plan", "n1");
    expect(link).toBe("https://live.test/app#plan?at=n1");
    expect([boardNameFromHash("#plan?at=n1"), placeFromHash("#plan?at=n1", "board:plan")]).toEqual(["board:plan", "n1"]);
    expect([placeFromHash("#plan?at=n1", "board:art"), placeFromHash("#plan", "board:plan"), placeFromHash("#plan?at=a/b", "board:plan")]).toEqual([null, null, null]);
  });

  const seek = (id: string, isSynced = false) => {
    const comments = new BoardComments(h.doc, ME);
    const onLost = vi.fn();
    let synced = () => {};
    const provider = { isSynced, on: (_: string, run: () => void) => void (synced = run), off: () => void (synced = () => {}) };
    const stop = seekPlace(id, { doc: h.doc, editor: h.editor, comments, provider, onLost });
    return { comments, onLost, stop, synced: () => synced() };
  };

  it("AC-1: shows the object once the board holds it", () => {
    const { onLost, synced } = seek("n");
    addItem(h.doc, { kind: "note", id: "n", x: 900, y: 900 });
    expect(h.selected()).toEqual(["n"]);
    h.editor.select([]);
    synced();
    addItem(h.doc, { kind: "note", id: "other", x: 0, y: 0 });
    expect([h.selected(), onLost.mock.calls.length]).toEqual([[], 0]);
  });

  it("AC-1: opens a comment and moves the view to its pin", () => {
    const { comments } = seek("x");
    const id = startThread(h.doc, { x: 2000, y: 2000, on: "" }, ME, "here", 1);
    expect(comments.state.get().open).toBe("");
    const found = seek(id);
    expect([found.comments.state.get().open, h.camera()]).toMatchObject([id, { x: 1600, y: 1700 }]);
  });

  it("AC-2: says that the object is gone, and only once the whole board is here", () => {
    const first = seek("gone");
    expect(first.onLost).not.toHaveBeenCalled();
    first.synced();
    expect([first.onLost.mock.calls.length, seek("gone", true).onLost.mock.calls.length]).toEqual([1, 1]);
    const left = seek("gone");
    left.stop();
    left.synced();
    expect(left.onLost).not.toHaveBeenCalled();
  });
});

describe("0000164 REQ-002 AC-2 and AC-3: news about objects, and a board that a person follows", () => {
  const call = (thread: string, more: object = {}) => ({ board: "a", thread, kind: "object", author: "Bo", words: "Look", ...more }) as Notice;

  it("lists the objects that call a person until they see them", async () => {
    vi.useFakeTimers();
    const list = vi.fn(() => Promise.resolve([call("n"), call("t", { kind: "mention" }), call("m", { board: "b" })]));
    const clear = vi.fn(() => Promise.resolve());
    const comments = new BoardComments(h.doc, ME, { board: "a", notices: fakeNotices({ list, clear }), people: () => Promise.resolve([]) });
    await comments.loadFresh();
    expect([comments.state.get().calls.map(({ thread }) => thread), [...comments.state.get().fresh]]).toEqual([["n"], ["t"]]);
    comments.readCall("n");
    vi.advanceTimersByTime(1500);
    expect([comments.state.get().calls, clear.mock.calls]).toEqual([[], [["a", "n"]]]);
    // Someone else names the person, so the page asks again.
    const other = new Y.Doc();
    const ask = async (more: Record<string, string>, id = "n") => {
      const before = list.mock.calls.length;
      if (listItems(other).some((item) => item.id === id)) updateItems(other, new Map([[id, more]]));
      else addItem(other, { kind: "card", id, x: 0, y: 0, w: 200, h: 100, ...more });
      Y.applyUpdate(h.doc, Y.encodeStateAsUpdate(other));
      await vi.advanceTimersByTimeAsync(1500);
      return list.mock.calls.length - before;
    };
    expect([await ask({}), await ask({ text: "x" }), await ask({ named: "bo me" }), await ask({ person: "Ada" }), await ask({ person: "Bo" }), await ask({ person: "Ada" }, "k")]).toEqual([0, 0, 1, 1, 1, 1]);
    comments.destroy();
    expect(await ask({ person: "Ada" })).toBe(0);
    vi.useRealTimers();
  });

  it("forgets a call that the person saw while the list was on its way", async () => {
    const comments = new BoardComments(h.doc, ME, { board: "a", notices: fakeNotices({ list: () => Promise.resolve([call("n"), call("o")]) }), people: () => Promise.resolve([]) });
    const loading = comments.loadFresh();
    comments.readCall("n");
    await loading;
    expect(comments.state.get().calls.map(({ thread }) => thread)).toEqual(["o"]);
    comments.destroy();
  });

  it("follows a board, and goes back when the server refuses", async () => {
    const follows = vi.fn(() => Promise.resolve(false)).mockRejectedValueOnce(new Error("offline"));
    const follow = vi.fn(() => Promise.resolve());
    const comments = new BoardComments(h.doc, ME, { board: "a", notices: fakeNotices({ follows, follow }), people: () => Promise.resolve([]) });
    const now = () => comments.state.get().follows;
    await comments.loadFollows();
    expect(now()).toBeNull();
    comments.showList(true);
    await settle();
    await comments.loadFollows();
    expect([now(), follows.mock.calls.length]).toEqual([false, 2]);
    await comments.follow(true);
    expect([now(), follow.mock.calls]).toEqual([true, [["a", true]]]);
    follow.mockRejectedValueOnce(new Error("offline"));
    await comments.follow(false);
    expect(now()).toBe(true);
  });

  it("asks nothing of a server without a sign-in", async () => {
    const comments = new BoardComments(h.doc, ME);
    await comments.loadFollows();
    await comments.follow(true);
    expect(comments.state.get().follows).toBeNull();
  });

  it("calls the routes of the server", async () => {
    const bodies: Record<string, object> = { "/api/v1/mail": { on: true, choice: "soon", address: null }, "/api/v1/boards/a/follow": { following: true }, "/api/v1/boards/a/activity": { activity: [] } };
    const fetchFn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>((url) => Promise.resolve(new Response(JSON.stringify(bodies[new URL(url).pathname] ?? {}))));
    const client = createNoticeClient("http://sync.test", () => Promise.resolve("token"), fetchFn);
    expect([await client.mail(), await client.follows("a"), await client.work("a")]).toEqual([bodies["/api/v1/mail"], true, []]);
    await client.chooseMail("daily");
    await client.follow("a", true);
    await client.follow("a", false);
    expect(fetchFn.mock.calls.slice(3).map(([url, init]) => [init?.method, new URL(url).pathname, init?.body])).toEqual([
      ["POST", "/api/v1/mail", JSON.stringify({ choice: "daily" })],
      ["POST", "/api/v1/boards/a/follow", undefined],
      ["DELETE", "/api/v1/boards/a/follow", undefined],
    ]);
  });
});
