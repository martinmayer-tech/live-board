import { listThreads, reply, startThread, type Author } from "board-model";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { BoardComments } from "./board-comments.ts";
import { createNoticeClient, type Notice } from "./board-notices.ts";
import { matching, mentionAt, namedIn, putMention, wordParts } from "./mentions.ts";
import { openThread, takeThread } from "./new-board.ts";

const PIN = { x: 0, y: 0, on: "" };
const [ME, BO, BOB]: [Author, Author, Author] = [{ id: "me", name: "Ada Lovelace" }, { id: "bo", name: "Bo" }, { id: "bob", name: "Bo Baker" }];

describe("0000153 REQ-001: a person writes a name (ADR-0137)", () => {
  it("AC-1: an @ at the start of a word begins a name", () => {
    const at = (text: string) => mentionAt(text, text.length);
    expect([at("@"), at("Hi @ad"), at("(@Ada L"), mentionAt("@ada x", 3)]).toEqual([{ from: 0, word: "" }, { from: 3, word: "ad" }, { from: 1, word: "Ada L" }, { from: 0, word: "ad" }]);
    expect([at("Hi"), at("a@b"), at("@ x"), at("@a\nb"), at(`@${"x".repeat(60)}`)]).toEqual(Array(5).fill(undefined));
  });

  it("AC-1: finds people by each part of a name", () => {
    const people = [ME, BO, BOB];
    expect([matching(people, ""), matching(people, "LOVE"), matching(people, "bo b"), matching(people, "x")]).toEqual([people, [ME], [BOB], []]);
    expect(matching(Array.from({ length: 9 }, () => BO), "b")).toHaveLength(6);
  });

  it("AC-1: puts the name in, and keeps only the people whom the text still names", () => {
    expect(putMention("Hi @a now", 3, 5, "Ada Lovelace")).toEqual({ text: "Hi @Ada Lovelace now", caret: 17 });
    expect(putMention("@", 0, 1, "Bo")).toEqual({ text: "@Bo ", caret: 4 });
    expect(namedIn("@Bo and", [BO, BO, ME])).toEqual([BO]);
    expect(namedIn("@x", [BO])).toEqual([]);
  });

  it("AC-2: a message shows its names apart, the longer one first", () => {
    expect(wordParts("Hi @Bo Baker, @Bo! a@b", [BO, BOB])).toEqual([{ text: "Hi " }, { text: "@Bo Baker", person: BOB }, { text: ", " }, { text: "@Bo", person: BO }, { text: "! a@b" }]);
    expect(wordParts("@Bo", [BO])).toEqual([{ text: "@Bo", person: BO }]);
    expect(wordParts("@Bo")).toEqual([{ text: "@Bo" }]);
  });
});

describe("0000153 REQ-003: what is new on a board", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function setup(notices: Partial<Notice>[] = []) {
    const doc = new Y.Doc();
    const old = startThread(doc, PIN, ME, "mine", 1);
    const clear = vi.fn(() => Promise.resolve());
    const list = vi.fn(() => Promise.resolve(notices.map((notice) => ({ thread: old, ...notice }) as Notice)));
    const people = vi.fn(() => Promise.resolve([ME, BO]));
    const comments = new BoardComments(doc, ME, { board: "a", notices: { list, clear }, people });
    const fresh = () => [...comments.state.get().fresh];
    return { doc, old, clear, list, people, comments, fresh };
  }

  it("AC-2: marks the threads that the server names, until the person opens one", async () => {
    const { old, clear, comments, fresh, list } = setup([{ board: "a" }, { board: "b", thread: "else" }]);
    await comments.loadFresh();
    await comments.loadFresh();
    expect([fresh(), list.mock.calls.length]).toEqual([[old], 1]);
    comments.open(old);
    expect(fresh()).toEqual([]);
    expect(clear).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(clear.mock.calls).toEqual([["a", old]]);
    comments.open(old);
    vi.advanceTimersByTime(5000);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("AC-2: marks a new answer or a name at once, and nothing else", async () => {
    const { doc, old, clear, comments, fresh } = setup();
    reply(doc, old, BO, "came with the board", 2);
    expect(fresh()).toEqual([]);
    await comments.loadFresh();
    const other = startThread(doc, PIN, BO, "not for me", 3);
    reply(doc, other, ME, "", 3);
    expect(fresh()).toEqual([]);
    reply(doc, other, BO, "@Ada Lovelace", 4, [ME]);
    reply(doc, old, ME, "my own words", 5);
    expect(fresh()).toEqual([other]);
    reply(doc, old, BO, "yes", 6);
    expect(fresh()).toEqual([other, old]);
    // An open thread counts as read, and the server hears of it.
    comments.open(old);
    reply(doc, old, BO, "more", 7);
    expect(fresh()).toEqual([other]);
    comments.destroy();
    vi.advanceTimersByTime(5000);
    expect(clear).not.toHaveBeenCalled();
  });

  it("AC-1: opens the thread from the home page once the board holds it", () => {
    vi.stubGlobal("location", { hash: "" });
    openThread("a", "t1");
    expect([location.hash, takeThread("board:b"), takeThread("board:a"), takeThread("board:a")]).toEqual(["#a", undefined, "t1", undefined]);
    vi.unstubAllGlobals();
    const { doc, comments } = setup();
    const from = new Y.Doc();
    const wanted = startThread(from, PIN, BO, "here", 1);
    const found = vi.fn();
    comments.want(wanted, found);
    expect(comments.state.get().open).toBe("");
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(from));
    expect([comments.state.get().open, found.mock.calls.length]).toEqual([wanted, 1]);
  });

  it("AC-1: offers the other members, and asks again after a failure", async () => {
    const { comments, people } = setup();
    people.mockRejectedValueOnce(new Error("offline"));
    expect(await comments.members()).toEqual([]);
    expect(await comments.members()).toEqual([BO]);
    expect(await comments.members()).toEqual([BO]);
    expect(people).toHaveBeenCalledTimes(2);
  });

  it("AC-1: sends the chosen people along with the words", () => {
    const { doc, old, comments } = setup();
    comments.open(old);
    void comments.send("@Bo please", 5, [BO, BOB]);
    comments.begin({ x: 1, y: 1 }, undefined);
    void comments.send("new @Bo", 6, [BO]);
    expect(listThreads(doc).flatMap(({ messages }) => messages.map(({ to }) => to))).toEqual([undefined, [BO], [BO]]);
  });

  it("AC-1: without sign-in there is nobody to name and nothing new", async () => {
    const doc = new Y.Doc();
    const comments = new BoardComments(doc, ME);
    await comments.loadFresh();
    const id = startThread(doc, PIN, ME, "x", 1);
    reply(doc, id, BO, "y", 2);
    expect([comments.canName, await comments.members(), comments.state.get().fresh.size]).toEqual([false, [], 0]);
  });

  it("AC-3: the client lists and clears", async () => {
    const calls: string[] = [];
    const fetchFn = (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${url as string}`);
      return Promise.resolve(new Response(init?.method === "GET" ? JSON.stringify({ notices: [{ board: "a" }] }) : null, { status: init?.method === "GET" ? 200 : 204 }));
    };
    const client = createNoticeClient("http://s", () => Promise.resolve("t"), fetchFn);
    expect(await client.list()).toEqual([{ board: "a" }]);
    await client.clear();
    await client.clear("a", "t1");
    expect(calls).toEqual(["GET http://s/api/v1/notices", "DELETE http://s/api/v1/notices", "DELETE http://s/api/v1/notices?board=a&thread=t1"]);
  });
});
