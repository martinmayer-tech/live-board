import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { listItems, listThreads } from "board-model";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startAgentHarness, waitFor, type AgentHarness } from "../../sync-server/test/agent-harness.ts";
import { BoardApiError, createBoardClient, type BoardClient } from "../src/board-client.ts";
import { createBoardMcpServer } from "../src/tools.ts";

const clients: Client[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
});

async function connect(board: BoardClient) {
  const [near, far] = InMemoryTransport.createLinkedPair();
  await createBoardMcpServer(board).connect(far);
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await client.connect(near);
  clients.push(client);
  return async (name: string, args: Record<string, unknown>) => {
    const result = (await client.callTool({ name, arguments: { boardId: "alpha", ...args } })) as { isError?: boolean; content: { text: string }[] };
    const text = result.content[0]?.text ?? "";
    return { text, json: (result.isError ? {} : JSON.parse(text)) as Record<string, unknown> & { items: Record<string, unknown>[]; thread: { id: string } } };
  };
}

describe("req-001-item-tools: agents work on a real board", () => {
  let harness: AgentHarness;
  let person: Awaited<ReturnType<AgentHarness["join"]>>;
  let use: Awaited<ReturnType<typeof connect>>;
  beforeEach(async () => {
    harness = await startAgentHarness();
    const ada = await harness.issuer.token("user-ada");
    person = await harness.join("alpha", ada);
    use = await connect(createBoardClient({ baseUrl: harness.base, token: (await harness.issue(ada, "write")).token }));
  });
  afterEach(() => harness.close());

  it("AC-1: adds, reads, changes, and deletes linked objects", async () => {
    const added = await use("add_items", { items: [{ kind: "note", id: "a", x: 0, y: 0, text: "Red door" }, { kind: "shape", id: "b", x: 400, y: 0 }, { kind: "connector", from: "a", to: "b" }] });
    const [a, b, line] = added.json.items.map((item) => item.id as string);
    expect(added.json.items[2]).toMatchObject({ from: a, to: b });
    expect((await use("update_items", { changes: [{ id: b, text: "Blue door", shape: "star" }] })).json.items).toMatchObject([{ id: b, shape: "star" }]);
    expect((await use("read_board", {})).json).toMatchObject({ title: "", comments: [], items: [{ id: a }, { id: b }, { id: line }] });
    expect((await use("read_board", { search: "blue" })).json.items.map((item) => item.id)).toEqual([b]);
    expect((await use("read_board", { kinds: ["connector", "note"] })).json.items.map((item) => item.id)).toEqual([a, line]);
    expect((await use("delete_items", { ids: [b, line] })).json).toEqual({ deleted: [b, line] });
    expect(await waitFor(() => listItems(person).length === 1, 1000)).toBe(true);
  });

  it("0000152 REQ-003 AC-2: an agent writes a table and a task, and finds words in a cell", async () => {
    const [table, card] = (await use("add_items", { items: [{ kind: "table", x: 0, y: 0, cells: "Name\tTeam\nAda\tMaths" }, { kind: "card", x: 0, y: 200, text: "Call Ada", status: "doing", due: "2026-12-31" }] })).json.items;
    expect([table, card]).toMatchObject([{ w: 320, h: 72 }, { status: "doing", due: "2026-12-31" }]);
    expect((await use("read_board", { search: "maths" })).json.items.map((item) => item.id)).toEqual([table?.id]);
    expect((await use("add_items", { items: [{ kind: "card", x: 0, y: 0, status: "late" }] })).text).toContain("status is not valid");
  });

  it("AC-1: a refusal says what is wrong", async () => {
    expect((await use("add_items", { items: [{ kind: "shape", x: 0, y: 0, fill: "red" }] })).text).toBe("Error: invalid-request (item 1: fill is not valid)");
    expect((await use("update_items", { changes: [{ id: "gone", x: 1 }] })).text).toBe("Error: invalid-request (item 1: id names no item)");
  });

  it("AC-2: draws a diagram beside what is on the board, or at a place", async () => {
    await use("add_items", { items: [{ kind: "note", x: 100, y: 50, w: 200, h: 100 }, { kind: "note", x: -400, y: 700 }] });
    const text = "flowchart LR\n a[Plan] --> b{Good?}\n b -->|Yes| c((Ship))";
    const drawn = await use("draw_diagram", { text });
    expect(drawn.json).toMatchObject({ x: 460, y: 50 });
    expect(drawn.json.items.map((item) => item.text ?? "")).toEqual(["Plan", "Good?", "Ship", "", "Yes"]);
    expect(Math.min(...drawn.json.items.map((item) => item.x as number))).toBe(460);
    expect((await use("draw_diagram", { text, x: 5, y: -9 })).json).toMatchObject({ x: 5, y: -9 });
    expect(await waitFor(() => listItems(person).length === 12, 1000)).toBe(true);
  });

  it("AC-2: draws a sequence with its lines at the place", async () => {
    const { x, y, w, h, items } = (await use("draw_diagram", { text: "@startuml\nAnn -> Bob : Hello\n@enduml", x: 3000, y: 2000 })).json as unknown as { x: number; y: number; w: number; h: number; items: Record<string, unknown>[] };
    expect([x, y]).toEqual([3000, 2000]);
    const [across, down] = [["x", "fromX", "toX"], ["y", "fromY", "toY"]].map((names) => items.flatMap((item) => names.map((name) => item[name])).filter((value): value is number => typeof value === "number" && value !== 0)) as [number[], number[]];
    expect([Math.min(...across) >= 3000, Math.max(...across) <= 3000 + w, Math.min(...down) >= 2000, Math.max(...down) <= 2000 + h]).toEqual([true, true, true, true]);
    expect(items.find((item) => item.text === "Hello")).toMatchObject({ kind: "connector" });
  });

  it("AC-3: comments, answers, and resolves", async () => {
    const [note] = (await use("add_items", { items: [{ kind: "note", x: 0, y: 0 }] })).json.items;
    const { id } = (await use("add_comment", { on: note?.id, text: "Why?" })).json.thread;
    expect((await use("add_comment", { thread: id, text: "Because" })).json.thread).toMatchObject({ id, messages: [{ author: "agent", text: "Why?" }, { text: "Because" }] });
    expect((await use("add_comment", { x: 0, y: 5, text: "Here" })).json.thread).toMatchObject({ x: 0, y: 5 });
    expect((await use("resolve_comment", { thread: id })).json).toEqual({ thread: id, resolved: true });
    expect(await waitFor(() => listThreads(person).some((thread) => thread.resolved), 1000)).toBe(true);
    expect((await use("resolve_comment", { thread: id, resolved: false })).json).toEqual({ thread: id, resolved: false });
    expect((await use("read_board", {})).json.comments).toMatchObject([{ id, resolved: false }, { x: 0 }]);
  });
});

describe("req-001-item-tools: calls that never leave, and answers that never arrive", () => {
  const never = vi.fn(() => Promise.reject(new BoardApiError(0, "unreachable")));
  const add = vi.fn(() => Promise.resolve([]));
  const board: BoardClient = {
    listNotes: never, createNote: never, updateNote: never, deleteNote: never, listItems: () => Promise.resolve({ title: "", items: [] }), addItems: () => add(),
    changeItems: never, deleteItems: never, listThreads: never, addComment: never, resolveThread: never,
  };

  it("AC-2: a diagram that nobody can read stays off the board", async () => {
    const use = await connect(board);
    expect((await use("draw_diagram", { text: "flowchart TD\n a[Open" })).text).toBe("Error: invalid-diagram (line 2 is not a box or a link)");
    expect((await use("draw_diagram", { text: "a --> b", x: 1 })).text).toBe("Error: x-and-y-together");
    expect(add).not.toHaveBeenCalled();
    expect((await use("draw_diagram", { text: "a --> b" })).json).toMatchObject({ x: 0, y: 0 });
  });

  it("AC-3: a comment needs one place", async () => {
    const use = await connect(board);
    for (const args of [{}, { x: 1 }, { on: "a", thread: "b" }, { on: "a", x: 1, y: 1 }, { on: "a", y: 1 }]) {
      expect((await use("add_comment", { text: "Hi", ...args })).text).toBe("Error: one-place (give thread, on, or x with y)");
    }
    expect((await use("add_comment", { text: "Hi", on: "a" })).text).toBe("Error: unreachable");
  });

  it("AC-1: an answer of another shape gives bad-response, and odd words of an error stay out", async () => {
    const answer = (status: number, body: unknown) => createBoardClient({ baseUrl: "http://127.0.0.1", token: "t", fetch: () => Promise.resolve(new Response(JSON.stringify(body), { status })) });
    const error = async (client: BoardClient) => (await client.listItems("a").then(() => undefined, (caught: unknown) => caught)) as BoardApiError;
    const good = { id: "a", kind: "shape", x: 1 };
    expect(await answer(200, { title: "T", items: [good] }).listItems("a")).toEqual({ title: "T", items: [good] });
    for (const body of [{ items: [] }, { title: "", items: [{ id: "a b", kind: "shape" }] }, { title: "", items: [{ id: "a", kind: "script" }] }, { title: "", items: [{ ...good, fill: {} }] }]) {
      expect((await error(answer(200, body))).code).toBe("bad-response");
    }
    expect(await error(answer(400, { error: "invalid-request", detail: "item 1: no" }))).toMatchObject({ code: "invalid-request", detail: "item 1: no" });
    for (const detail of ["two\nlines", "x".repeat(201), 7, ""]) expect((await error(answer(400, { error: "invalid-request", detail }))).detail).toBeUndefined();
  });
});
