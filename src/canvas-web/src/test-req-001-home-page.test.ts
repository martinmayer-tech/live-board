import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_RECENT, boardLabel, createBoardList, createBoardRemoval, findBoards, forgetBoard, recentBoards, rememberBoard } from "./board-list.ts";
import { isHome } from "./board-name.ts";
import { startCopy, startNewBoard, takeCopy, takeTemplate } from "./new-board.ts";
import { allTemplates } from "./templates.ts";

const page = { hash: "" };
vi.stubGlobal("location", page);

function memory(start?: string) {
  const values = new Map<string, string>(start === undefined ? [] : [["live-board:recent", start]]);
  return () => ({ getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) });
}
const refuses = () => {
  throw new Error("storage is off");
};

beforeEach(() => {
  page.hash = "";
});

describe("req-001-home-page: the boards of a person", () => {
  it("AC-1: asks the server with the token, and reads each board", async () => {
    const fetchFn = vi.fn(() => Promise.resolve(Response.json({ boards: [{ id: "a", title: "Plan", role: "viewer", updatedAt: "2026-12-31T10:00:00.000Z" }, { id: "b", title: "", role: "owner", updatedAt: null }] })));
    const load = createBoardList("http://sync.test", () => Promise.resolve("person"), fetchFn);
    expect(await load()).toEqual([
      { id: "a", title: "Plan", role: "viewer", at: Date.UTC(2026, 11, 31, 10) },
      { id: "b", title: "", role: "owner", at: 0 },
    ]);
    expect(fetchFn).toHaveBeenCalledWith("http://sync.test/api/v1/boards", { method: "GET", headers: { Authorization: "Bearer person" }, body: undefined });
  });

  it("0000143 REQ-001 AC-1 and AC-2: an owner deletes the board, and anyone else takes themselves off it", async () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    const remove = createBoardRemoval("http://sync.test", "ada/1", () => Promise.resolve("person"), fetchFn);
    for (const role of ["owner", "member", "viewer"] as const) await remove({ id: "a", title: "", role, at: 0 });
    const calls = fetchFn.mock.calls as unknown as [string, RequestInit][];
    const mine = "http://sync.test/api/v1/boards/a/members/ada%2F1";
    expect(calls.map(([url, init]) => [url, init.method])).toEqual([["http://sync.test/api/v1/boards/a", "DELETE"], [mine, "DELETE"], [mine, "DELETE"]]);
  });

  it("AC-1: finds boards by their title and address", () => {
    const boards = [{ id: "team-a", title: "Plan 2027", at: 1 }, { id: "team-b", title: "Retro", at: 1 }];
    const ids = (search: string) => findBoards(boards, search).map(({ id }) => id);
    expect([ids(""), ids(" PLAN team "), ids("team-b"), ids("plan retro")]).toEqual([["team-a", "team-b"], ["team-a"], ["team-b"], []]);
  });

  it("AC-1: names a board without a title", () => {
    expect([boardLabel({ id: "x", title: "Plan" }), boardLabel({ id: "x", title: "" }), boardLabel({ id: "lobby", title: "" })]).toEqual(["Plan", "Untitled board", "Lobby"]);
  });

  it("only the bare address is the home page", () => {
    expect(["", "#", "#a", "#lobby"].map(isHome)).toEqual([true, true, false, false]);
  });
});

describe("req-001-home-page: without sign-in, the browser remembers", () => {
  it("AC-4: keeps the last opened first, each board once", () => {
    const store = memory();
    rememberBoard(store, "a", "", 1);
    rememberBoard(store, "b", "Retro", 2);
    rememberBoard(store, "a", "Plan", 3);
    expect(recentBoards(store)).toEqual([{ id: "a", title: "Plan", at: 3 }, { id: "b", title: "Retro", at: 2 }]);
    for (let i = 0; i <= MAX_RECENT; i++) rememberBoard(store, `n${i}`, "", i);
    expect(recentBoards(store)).toHaveLength(MAX_RECENT);
    expect(recentBoards(store)[0]?.id).toBe(`n${MAX_RECENT}`);
  });

  it("0000143 REQ-001 AC-3: forgets one board", () => {
    const store = memory();
    rememberBoard(store, "a", "", 1);
    rememberBoard(store, "b", "", 2);
    forgetBoard(store, "b");
    expect(recentBoards(store).map(({ id }) => id)).toEqual(["a"]);
    expect(() => forgetBoard(refuses, "a")).not.toThrow();
  });

  it("AC-4: reads damaged or refused storage as no boards", () => {
    expect(recentBoards(memory("{"))).toEqual([]);
    expect(recentBoards(memory('{"id":"a"}'))).toEqual([]);
    expect(recentBoards(memory('[null,5,{"id":"a"},{"id":1,"title":"x","at":1},{"id":"b","title":"x","at":"1"},{"id":"c","title":"x","at":1,"more":2}]'))).toEqual([{ id: "c", title: "x", at: 1 }]);
    expect(recentBoards(refuses)).toEqual([]);
    expect(() => rememberBoard(refuses, "a", "")).not.toThrow();
  });
});

describe("req-001-home-page: a new board", () => {
  it("AC-2: a new board takes its template once, and no other board does", () => {
    const template = allTemplates()[3]!;
    startNewBoard(template);
    const board = `board:${page.hash.slice(1)}`;
    expect(page.hash).toMatch(/^#board-[0-9a-f]{16}$/);
    expect(takeTemplate("board:other")).toBeUndefined();
    expect(takeTemplate(board)?.id).toBe(template.id);
    expect(takeTemplate(board)).toBeUndefined();
  });

  it("0000143 REQ-002 AC-1: a copy goes to its own new board once", () => {
    startCopy("Plan", "{}");
    const board = `board:${page.hash.slice(1)}`;
    expect([takeCopy("board:other"), takeCopy(board), takeCopy(board), takeTemplate(board)]).toEqual([undefined, { title: "Copy of Plan", file: "{}" }, undefined, undefined]);
    startCopy("", "{}");
    expect(takeCopy(`board:${page.hash.slice(1)}`)?.title).toBe("Copy of a board");
  });

  it("AC-2: a blank board forgets a template that nobody took", () => {
    startNewBoard(allTemplates()[0]);
    const first = `board:${page.hash.slice(1)}`;
    startNewBoard();
    expect(takeTemplate(first)).toBeUndefined();
    expect(takeTemplate(`board:${page.hash.slice(1)}`)).toBeUndefined();
  });
});
