import { createNote, listNotes, setTitle } from "board-model";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryMembership, type MembershipStore } from "../src/membership.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { visitBoard, type BoardVisit } from "./board-visit.ts";

const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.from("rest")]);
let h: AgentHarness;
const visits: BoardVisit[] = [];
afterEach(async () => {
  for (const visit of visits.splice(0)) visit.leave();
  await h.close();
});

async function visit(token: string, board = "alpha"): Promise<BoardVisit> {
  const page = await visitBoard(h, board, token);
  visits.push(page);
  return page;
}

function call(method: string, path: string, token?: string, body?: unknown): Promise<Response> {
  return fetch(`${h.base}/api/v1/boards${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function answer(response: Promise<Response>): Promise<string> {
  const got = await response;
  const text = await got.text();
  return `${got.status} ${text ? ((JSON.parse(text) as { error?: string }).error ?? "") : ""}`.trim();
}

/** Ada owns alpha, and Grace joins it with an invite for the role. */
async function start(role: "member" | "viewer" = "viewer", options: Parameters<typeof startAgentHarness>[0] = {}): Promise<{ ada: string; grace: string }> {
  h = await startAgentHarness(options);
  const [ada, grace] = [await h.issuer.token("ada"), await h.issuer.token("grace")];
  await h.admit(ada);
  const { code } = (await (await call("POST", "/alpha/invites", ada, { role })).json()) as { code: string };
  expect(await (await call("POST", "/alpha/members", grace, { invite: code })).json()).toEqual({ role });
  return { ada, grace };
}

describe("req-002-view-only: a viewer sees the board and changes nothing", () => {
  it("AC-1: a viewer gets the notes, and the server drops what they write", async () => {
    const { ada, grace } = await start();
    const [owner, viewer] = [await visit(ada), await visit(grace)];
    createNote(viewer.doc, { x: 0, y: 0, text: "from the viewer" });
    createNote(owner.doc, { x: 0, y: 0, text: "from the owner" });
    await vi.waitFor(() => expect(listNotes(viewer.doc)).toHaveLength(2));
    const late = await visit(ada);
    expect(listNotes(late.doc).map((note) => note.text)).toEqual(["from the owner"]);
  });

  it("AC-1: a viewer reads pictures and adds none", async () => {
    const { ada, grace } = await start();
    const add = (token: string) => fetch(`${h.base}/api/v1/boards/alpha/pictures`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/png" }, body: PNG });
    expect(await answer(add(grace))).toBe("403 read-only");
    const { id } = (await (await add(ada)).json()) as { id: string };
    expect((await call("GET", `/alpha/pictures/${id}`, grace)).status).toBe(200);
  });

  it("AC-2: a change of role closes the page of the person, who joins again with the new one", async () => {
    const { ada, grace } = await start();
    const [owner, viewer] = [await visit(ada), await visit(grace)];
    expect(await answer(call("POST", "/alpha/members/grace", ada, { role: "member" }))).toBe("204");
    await vi.waitFor(() => expect(viewer.closed()).toMatch(/:role-changed$/));
    expect(owner.closed()).toBe("");
    const again = await visit(grace);
    createNote(again.doc, { x: 0, y: 0, text: "now I can" });
    await vi.waitFor(() => expect(listNotes(owner.doc).map((note) => note.text)).toEqual(["now I can"]));
  });

  it("AC-2: only the owner gives roles, and nobody changes the owner", async () => {
    const { ada, grace } = await start("member");
    const viewer = { role: "viewer" };
    expect(await answer(call("POST", "/alpha/members/grace", grace, viewer))).toBe("403 not-owner");
    expect(await answer(call("POST", "/alpha/members/ada", ada, viewer))).toBe("409 owner-stays");
    expect(await answer(call("POST", "/alpha/members/nobody", ada, viewer))).toBe("404 not-found");
    expect(await answer(call("POST", "/alpha/members/grace", ada, { role: "admin" }))).toBe("400 invalid-request");
    expect(await answer(call("POST", "/alpha/invites", ada, { role: "owner" }))).toBe("400 invalid-request");
    expect(await h.members.role("board:alpha", "grace")).toBe("member");
  });

  it("AC-3: an agent of a viewer only reads", async () => {
    const { ada, grace } = await start("member");
    const { token } = await h.issue(grace, "write");
    const post = () => answer(call("POST", "/alpha/notes", token, { x: 0, y: 0, text: "agent" }));
    expect(await post()).toBe("201");
    const socket = await visit(token);
    await call("POST", "/alpha/members/grace", ada, { role: "viewer" });
    await vi.waitFor(() => expect(socket.closed()).toMatch(/:role-changed$/));
    expect(await post()).toBe("403 read-only");
    expect((await call("GET", "/alpha/notes", token)).status).toBe(200);
  });

  it("AC-2: a change during a join closes the connection", async () => {
    const memory = createMemoryMembership();
    // The join sees the old role, and the check after it sees the new one.
    const members: MembershipStore = { ...memory, open: () => Promise.resolve("member"), rolesOf: (_, boards) => Promise.resolve(new Map(boards.map((board) => [board, "viewer"]))) };
    h = await startAgentHarness({ members });
    const page = await visit(await h.issuer.token("grace"));
    await vi.waitFor(() => expect(page.closed()).toMatch(/:role-changed$/));
  });
});

describe("req-001-home-page: a person lists their boards", () => {
  interface Listed {
    boards: { id: string; role: string; title: string; updatedAt: string | null }[];
  }
  const list = async (token: string) => ((await (await call("GET", "", token)).json()) as Listed).boards;

  it("AC-1: the list holds each board of the person, with its role, title, and last change", async () => {
    const { ada, grace } = await start();
    await h.admit(grace, "beta");
    const page = await visit(ada);
    setTitle(page.doc, "Plan 2027");
    await vi.waitFor(async () => expect((await list(ada))[0]?.title).toBe("Plan 2027"));
    page.leave();
    // The store of the last leave carries the title on.
    await vi.waitFor(async () => expect(await list(grace)).toEqual([{ id: "alpha", role: "viewer", title: "Plan 2027", updatedAt: expect.any(String) as string, owner: "ada", sketch: { w: 0, h: 0, marks: [] } }, { id: "beta", role: "owner", title: "", updatedAt: null, owner: "grace" }]));
  });

  it("AC-1: refuses a bad caller, method, or origin", async () => {
    const { ada, grace } = await start();
    const { token } = await h.issue(grace, "read");
    expect([await answer(call("GET", "")), await answer(call("GET", "", token)), await answer(call("POST", "", ada, {}))]).toEqual(["401 unauthorised", "401 unauthorised", "405 method-not-allowed"]);
    const from = (origin: string, method = "GET") => fetch(`${h.base}/api/v1/boards`, { method, headers: { Origin: origin, Authorization: `Bearer ${ada}` } });
    expect((await from("https://evil.example")).status).toBe(403);
    expect((await from("http://localhost:5173", "OPTIONS")).status).toBe(204);
    expect((await from("http://localhost:5173")).headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });

  it("AC-1: caps the calls of one person", async () => {
    const { ada, grace } = await start();
    const statuses = await Promise.all(Array.from({ length: 121 }, async () => (await call("GET", "", ada)).status));
    expect(statuses.filter((status) => status === 429)).toHaveLength(1);
    expect((await call("GET", "", grace)).status).toBe(200);
  });

  it("AC-1: answers 503 with auth off, and for a store that fails", async () => {
    h = await startAgentHarness({ auth: { disabled: true } });
    expect(await answer(call("GET", ""))).toBe("503 membership-off");
    await h.close();
    const failing: MembershipStore = { ...createMemoryMembership(), boardsOf: () => Promise.reject(new Error("database down")) };
    h = await startAgentHarness({ members: failing });
    expect(await answer(call("GET", "", await h.issuer.token("ada")))).toBe("503 auth-unavailable");
  });
});
