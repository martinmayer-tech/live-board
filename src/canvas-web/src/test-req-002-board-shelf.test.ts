import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TokenApiError } from "./agent-tokens.ts";
import { createBoardList, inOrder, type BoardEntry } from "./board-list.ts";
import { createHomeClient, spaceInviteFromHash, spaceInviteLink, whyNot, type HomeClient, type SpaceEntry } from "./home-client.ts";
import { mount } from "./hook-runtime.ts";
import { putInSpace, takeItem, takeSpace } from "./new-board.ts";
import type { TemplateClient } from "./own-templates.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));

const SPACE = "0b0e9d3a-1111-4222-8333-444455556666";
const CODE = "c".repeat(43);
const address = { hash: "", href: "http://live.test/app?x=1#old" };
vi.stubGlobal("location", address);
const { BoardShelf } = await import("./BoardShelf.tsx");
const { JoinSpace } = await import("./JoinSpace.tsx");

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const down = () => Promise.reject(new TokenApiError("read-only"));
type Mocked = { [K in Exclude<keyof HomeClient, "userId">]: ReturnType<typeof vi.fn<HomeClient[K]>> } & { userId: string };
let home: Mocked;
let boards: BoardEntry[];
const kept = new Map<string, string>();

beforeEach(() => {
  kept.clear();
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
  const done = () => Promise.resolve();
  const team: SpaceEntry = { id: SPACE, name: "Team", role: "owner" };
  home = {
    userId: "ada",
    star: vi.fn(done),
    bin: vi.fn(() => Promise.resolve([])),
    restore: vi.fn(done),
    search: vi.fn(() => Promise.resolve([])),
    spaces: vi.fn(() => Promise.resolve([team])),
    createSpace: vi.fn((name: string) => Promise.resolve({ id: "new", name, role: "owner" as const })),
    renameSpace: vi.fn(done),
    deleteSpace: vi.fn(done),
    people: vi.fn(() => Promise.resolve([{ userId: "ada", name: "Ada", role: "owner" as const, addedAt: "" }, { userId: "bo", name: "Bo", role: "viewer" as const, addedAt: "" }])),
    invite: vi.fn(() => Promise.resolve(CODE)),
    cancelInvites: vi.fn(done),
    join: vi.fn(done),
    setRole: vi.fn(done),
    leave: vi.fn(done),
    addBoard: vi.fn(done),
    dropBoard: vi.fn(done),
  };
  boards = [
    { id: "a", title: "Plan", role: "owner", at: 1000, owner: "Ada", sketch: { w: 400, h: 200, marks: [["box", 0, 0, 10, 10, "#ffd166"], ["round", 0, 0, 10, 10, "#ffd166"], ["line", 0, 0, 10, 10, "#ffd166"], ["outline", 0, 0, 10, 10, "#ffd166"]] } },
    { id: "b", title: "Art", role: "member", at: 3000, owner: "Zoe", space: SPACE, viaSpace: true },
    { id: "c", title: "Zoo", role: "viewer", at: 2000, owner: "Bo", starred: true },
  ];
});
afterEach(() => vi.useRealTimers());

const call = (props: Record<string, unknown> | undefined, handler: string, event: object = {}) => (props?.[handler] as (e: unknown) => unknown)(event);

async function open(more: { home?: HomeClient | undefined; space?: string; templates?: TemplateClient } = {}) {
  const onReload = vi.fn();
  const onRemove = vi.fn<(board: BoardEntry) => Promise<void>>(() => Promise.resolve());
  const props = { boards, onBoards: (change: (shown: BoardEntry[] | null) => BoardEntry[] | null) => void (props.boards = change(props.boards) ?? []), onRemove, onReload, home: "home" in more ? more.home : home, templates: more.templates, space: more.space };
  // The page holds the boards, so a change shows at the next render.
  const view = mount(createElement(() => createElement(BoardShelf, { ...props })));
  const rest = async () => {
    for (let times = 0; times < 2; times += 1) {
      view.text();
      await settle();
    }
  };
  await rest();
  const links = () => view.all(({ "data-testid": name }) => name === "board-card").map(({ href }) => href);
  const cards = (name: string) => view.all(({ "data-testid": own }) => own === name);
  return { view, rest, links, cards, onReload, onRemove };
}

describe("0000163 REQ-002: the order of the boards", () => {
  it("AC-1: a star goes first, then the chosen order, and the last change wins a tie", () => {
    const ids = (order: Parameters<typeof inOrder>[1]) => inOrder(boards, order).map(({ id }) => id).join("");
    expect([ids("changed"), ids("name"), ids("owner")]).toEqual(["cba", "cba", "cab"]);
    expect(inOrder([{ id: "x", title: "", at: 1 }, { id: "y", title: "", at: 2 }], "owner").map(({ id }) => id)).toEqual(["y", "x"]);
  });

  it("AC-2: keeps the order in this browser, also when storage is refused", async () => {
    const { view, links } = await open();
    expect(links()).toEqual(["#c", "#b", "#a"]);
    call(view.named("board-order"), "onChange", { target: { value: "owner" } });
    expect([links(), kept.get("live-board:order")]).toEqual([["#c", "#a", "#b"], "owner"]);
    expect((await open()).links()).toEqual(["#c", "#a", "#b"]);
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("refused"); }, setItem: () => { throw new Error("refused"); } });
    const refused = await open();
    call(refused.view.named("board-order"), "onChange", { target: { value: "name" } });
    expect(refused.links()).toEqual(["#c", "#b", "#a"]);
  });

  it("AC-1: a person stars a board, and sees the starred ones alone", async () => {
    const { view, rest, cards, links } = await open();
    await call(cards("board-star")[2], "onClick");
    await rest();
    expect(home.star).toHaveBeenCalledWith("a", true);
    expect(links()).toEqual(["#c", "#a", "#b"]);
    view.click("view-starred");
    expect(links()).toEqual(["#c", "#a"]);
    for (const at of [0, 0]) {
      call(cards("board-star")[at], "onClick");
      await rest();
    }
    expect(view.text()).toContain("No board has a star.");
    expect(home.star).toHaveBeenLastCalledWith("a", false);
  });

  it("without a sign-in, the shelf has an order and a search alone", async () => {
    const { view, cards } = await open({ home: undefined });
    expect([view.has("view-all"), cards("board-star"), cards("board-move")]).toEqual([false, [], []]);
    expect(view.all((_, type) => type === "option").map(({ value }) => value)).toEqual(["changed", "name"]);
  });
});

describe("0000163 REQ-001: spaces on the home page", () => {
  it("AC-1: makes a space and goes to it", async () => {
    const { view, rest, links } = await open();
    view.click("space-new");
    call(view.named("space-name"), "onChange", { target: { value: " Art " } });
    const form = () => view.all((_, type) => type === "form")[0];
    call(form(), "onSubmit", { preventDefault: () => {} });
    await rest();
    expect(home.createSpace).toHaveBeenCalledWith("Art");
    expect([links(), view.text().includes("No board is in this space yet.")]).toEqual([[], true]);
    view.click("space-new");
    call(form(), "onSubmit", { preventDefault: () => {} });
    call(view.named("space-name"), "onKeyDown", { key: "Escape" });
    expect([view.has("space-name"), home.createSpace.mock.calls.length]).toEqual([false, 1]);
  });

  it("AC-2: an owner puts a board in a space and takes it out, and nobody leaves a board of a space", async () => {
    const { view, rest, cards } = await open();
    expect(cards("board-remove").map(({ title }) => title)).toEqual(["Leave", "Delete"]);
    expect(cards("board-move")).toHaveLength(1);
    call(cards("board-move")[0], "onClick");
    home.addBoard.mockImplementationOnce(down);
    call(view.named("board-space"), "onChange", { target: { value: SPACE } });
    await rest();
    expect(view.text()).toContain("Your role in this space doesn't allow it.");
    call(view.named("board-space"), "onChange", { target: { value: SPACE } });
    await rest();
    expect(home.addBoard).toHaveBeenLastCalledWith(SPACE, "a");
    call(cards("board-move")[0], "onClick");
    call(view.named("board-space"), "onChange", { target: { value: "" } });
    await rest();
    expect(home.dropBoard).toHaveBeenCalledWith(SPACE, "a");
  });

  it("AC-1: a new board of a space remembers where it goes, once", async () => {
    const { view } = await open({ space: SPACE });
    view.click("space-board");
    const board = `board:${address.hash.slice(1)}`;
    expect([takeSpace("board:other"), takeSpace(board), takeSpace(board)]).toEqual([undefined, SPACE, undefined]);
    putInSpace("x");
    expect(takeSpace(board)).toBe("x");
  });

  it("AC-1 and AC-3: the owner invites, changes roles, renames, hands on, and deletes", async () => {
    const { view, rest, links, onReload } = await open({ space: SPACE });
    await rest();
    expect(links()).toEqual(["#b"]);
    expect(view.text()).toContain("Bo");
    view.click("space-invite");
    await rest();
    expect(view.text()).toContain(`http://live.test/app#space=${SPACE}&invite=${CODE}`);
    call(view.saying("button", "Remove"), "onClick");
    await rest();
    expect([home.leave.mock.calls, view.has("space-link")]).toEqual([[[SPACE, "bo"]], false]);
    call(view.named("space-rename"), "onChange", { target: { value: "Crew" } });
    call(view.all((_, type) => type === "form")[0], "onSubmit", { preventDefault: () => {} });
    await rest();
    expect([home.renameSpace.mock.calls, view.text().includes("New board in Crew")]).toEqual([[[SPACE, "Crew"]], true]);
    home.deleteSpace.mockImplementationOnce(down);
    for (let times = 0; times < 2; times += 1) {
      view.click("space-delete");
      view.click("space-sure");
      await rest();
    }
    expect([view.has("view-space"), links().length, onReload.mock.calls.length]).toEqual([false, 3, 1]);
  });

  it("AC-3: a viewer of a space only leaves it", async () => {
    home.spaces.mockResolvedValue([{ id: SPACE, name: "Team", role: "viewer" }]);
    const templates = { ofSpace: vi.fn(() => templates), list: vi.fn(() => Promise.resolve([{ id: "t", name: "Ours", createdAt: "" }])), file: vi.fn(() => Promise.resolve("{}")) } as unknown as TemplateClient;
    const { view, rest, cards } = await open({ space: SPACE, templates });
    await rest();
    expect([view.has("space-board"), view.has("space-invite"), view.has("space-rename"), cards("board-move")]).toEqual([false, false, false, []]);
    expect([view.has("own-template"), view.has("template-remove")]).toEqual([true, false]);
    view.click("space-leave");
    view.click("space-sure");
    await rest();
    expect([home.leave.mock.calls, view.has("view-space")]).toEqual([[[SPACE]], false]);
  });

  it("a failure of the spaces leaves the boards", async () => {
    home.spaces.mockRejectedValue(new Error("offline"));
    const { view, links } = await open();
    expect([view.text().includes("Your spaces didn't load."), links().length]).toEqual([true, 3]);
  });
});

describe("0000163 REQ-003 and REQ-004: the bin and the search", () => {
  it("REQ-003 AC-2: shows how long a board stays, and brings it back", async () => {
    const day = 86_400_000;
    const gone = (id: string, days: number) => ({ id, title: id, deletedAt: new Date(Date.now() + (days - 30) * day).toISOString(), endsAt: new Date(Date.now() + days * day - 1000).toISOString() });
    home.bin.mockResolvedValue([gone("one", 1), gone("two", 12)]);
    const { view, rest, onReload, cards } = await open();
    view.click("view-bin");
    await rest();
    expect(["Gone for good within a day", "Gone for good in 12 days"].filter((words) => !view.text().includes(words))).toEqual([]);
    home.restore.mockRejectedValueOnce(new Error("offline"));
    for (let times = 0; times < 2; times += 1) {
      call(cards("bin-restore")[1], "onClick");
      await rest();
    }
    expect([home.restore.mock.calls, onReload.mock.calls.length, view.has("bin")]).toEqual([[["two"], ["two"]], 1, false]);
  });

  it("REQ-003: says when the bin is empty, and when it doesn't load", async () => {
    const { view, rest } = await open();
    view.click("view-bin");
    await rest();
    expect(view.text()).toContain("Your bin is empty.");
    home.bin.mockRejectedValue(new Error("offline"));
    view.click("view-all");
    view.text();
    view.click("view-bin");
    await rest();
    expect(view.text()).toContain("That didn't work. Try again soon.");
  });

  it("REQ-004 AC-2: searches after a rest, and opens the board at the object", async () => {
    vi.useFakeTimers();
    home.search.mockResolvedValue([{ id: "a", title: "Plan", places: [{ item: "n1", words: "Buy jam" }] }, { id: "b", title: "Art", places: [] }]);
    const view = mount(createElement(BoardShelf, { boards, onBoards: vi.fn(), onRemove: () => Promise.resolve(), onReload: vi.fn(), home, templates: undefined, space: undefined }));
    const type = async (value: string, rest: number) => {
      call(view.named("Search your boards"), "onChange", { target: { value } });
      view.text();
      await vi.advanceTimersByTimeAsync(rest);
      return view.text();
    };
    await type("j", 1000);
    expect(home.search).not.toHaveBeenCalled();
    expect(await type("ja", 100)).toContain("Searching inside your boards");
    expect(await type("jam", 300)).toContain("Buy jam");
    expect([home.search.mock.calls, view.all(({ "data-testid": name }) => name === "found-place").length]).toEqual([[["jam"]], 1]);
    view.click("found-place");
    expect([address.hash, takeItem("board:b"), takeItem("board:a"), takeItem("board:a")]).toEqual(["#a", undefined, "n1", undefined]);
    home.search.mockResolvedValue([]);
    expect(await type("none", 300)).toContain("Nothing inside your boards matches.");
    home.search.mockRejectedValue(new Error("offline"));
    expect(await type("nope", 300)).toContain("The search inside your boards didn't work.");
  });
});

describe("0000163: the client and the links", () => {
  it("calls one route for each step", async () => {
    const seen: string[] = [];
    const fetchFn = vi.fn((url: string, init?: RequestInit) => {
      seen.push(`${init?.method} ${url.replace("http://sync.test/api/v1/", "")}${typeof init?.body === "string" ? ` ${init.body}` : ""}`);
      return Promise.resolve(Response.json({ boards: [], spaces: [], members: [], code: CODE }));
    });
    const client = createHomeClient("http://sync.test", "ada", () => Promise.resolve("t"), fetchFn);
    await client.star("a", true);
    await client.star("a", false);
    expect([await client.bin(), await client.search("jam"), await client.spaces(), await client.people("s"), await client.invite("s", "viewer")]).toEqual([[], [], [], [], CODE]);
    for (const step of [client.restore("a"), client.createSpace("T"), client.renameSpace("s", "U"), client.deleteSpace("s"), client.cancelInvites("s"), client.join("s", CODE), client.setRole("s", "b/o", "owner"), client.leave("s"), client.leave("s", "bo"), client.addBoard("s", "a"), client.dropBoard("s", "a")]) await step;
    expect(seen).toEqual([
      "POST boards/a/star", "DELETE boards/a/star", "GET bin", 'POST search {"words":"jam"}', "GET spaces", "GET spaces/s/members", 'POST spaces/s/invites {"role":"viewer"}',
      "POST bin/a", 'POST spaces {"name":"T"}', 'POST spaces/s {"name":"U"}', "DELETE spaces/s", "DELETE spaces/s/invites", `POST spaces/s/members {"invite":"${CODE}"}`, 'POST spaces/s/members/b%2Fo {"role":"owner"}', "DELETE spaces/s/members/ada", "DELETE spaces/s/members/bo", "POST spaces/s/boards/a", "DELETE spaces/s/boards/a",
    ]);
  });

  it("reads an invite link to a space, and nothing else", () => {
    const link = spaceInviteLink(address.href, SPACE, CODE);
    expect(link).toBe(`http://live.test/app#space=${SPACE}&invite=${CODE}`);
    expect(spaceInviteFromHash(new URL(link).hash)).toEqual({ space: SPACE, code: CODE });
    expect(["", "#a", `#space=${SPACE}`, `#space=x&invite=${CODE}`, `#a&invite=${CODE}`].map(spaceInviteFromHash)).toEqual([null, null, null, null, null]);
    expect([whyNot(new TokenApiError("space-full")), whyNot(new TokenApiError("other"))]).toEqual(["This space has 200 people, which is the limit.", "That didn't work. Try again soon."]);
  });

  it("joins a space, or says why not and goes home", async () => {
    const onDone = vi.fn();
    const join = vi.fn(() => Promise.resolve()).mockRejectedValueOnce(new TokenApiError("invite-invalid"));
    const refused = mount(createElement(JoinSpace, { client: { join }, space: SPACE, code: CODE, onDone }));
    refused.text();
    await settle();
    expect(refused.text()).toContain("This invite link was used");
    call(refused.saying("button", "See your boards"), "onClick");
    const joined = mount(createElement(JoinSpace, { client: { join }, space: SPACE, code: CODE, onDone }));
    joined.text();
    await settle();
    expect(onDone.mock.calls).toEqual([[], [SPACE]]);
  });

  it("lists boards with what the server says of them", async () => {
    const load = createBoardList("http://sync.test", () => Promise.resolve("t"), () => Promise.resolve(Response.json({ boards: [{ id: "a", title: "T", role: "owner", updatedAt: "1970-01-01T00:00:01Z", starred: true, owner: "Ada" }, { id: "b", title: "", role: "viewer", updatedAt: null, viaSpace: true }] })));
    expect(await load()).toEqual([{ id: "a", title: "T", role: "owner", at: 1000, starred: true, owner: "Ada" }, { id: "b", title: "", role: "viewer", at: 0, viaSpace: true }]);
  });
});
