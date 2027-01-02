import { encode } from "uqr";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { listThreads, startThread } from "board-model";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { TokenApiError } from "./agent-tokens.ts";
import { BoardComments } from "./board-comments.ts";
import { createMemberClient, type BoardLink, type LinkWish } from "./board-members.ts";
import { boardNameFromHash, embedCode, linkFromHash, openLink } from "./board-name.ts";
import { createHarness } from "./editor-harness.ts";
import { allowFraming, embedOrigins } from "./frame-rule.ts";
import { createPassKeep, type GuestPass } from "./guest-pass.ts";
import { mount } from "./hook-runtime.ts";
import type { SyncAuth } from "./sync.ts";
import { createThreadClient, type ThreadClient } from "./thread-client.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));

const copied = vi.fn();
vi.stubGlobal("navigator", { clipboard: { writeText: copied } });
vi.stubGlobal("location", { href: "https://board.test/#plan" });
const answers = vi.fn<(path: string, body: unknown, method: string) => unknown>();
vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
  const found = answers(url.replace("https://sync.test/api/v1/", ""), init.body ? (JSON.parse(init.body as string) as unknown) : undefined, init.method ?? "");
  return Promise.resolve(typeof found === "string" ? Response.json({ error: found }, { status: 403 }) : found === undefined ? new Response(null, { status: 204 }) : Response.json(found));
});
const { GuestDoor } = await import("./GuestDoor.tsx");
const { LinkCode, LinkPanel, passwordWish } = await import("./LinkPanel.tsx");

const BASE = "https://sync.test";
const CODE = "c".repeat(43);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const event = (value: unknown) => ({ preventDefault: () => undefined, target: { value, checked: value } });
const pass = (more: Partial<GuestPass> = {}): GuestPass => ({ token: "t", board: "plan", role: "viewer", userId: "guest:1", name: "Ann (guest)", expiresAt: new Date(Date.now() + 60_000).toISOString(), ...more });
function memory() {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) };
}
beforeEach(() => {
  answers.mockReset();
  copied.mockReset();
});

describe("0000159 REQ-001: the address of an open link", () => {
  it("AC-1: holds the board and the code, and opens that board", () => {
    const link = openLink("https://board.test/#plan?link=old", "board:plan", CODE);
    expect(link).toBe(`https://board.test/#plan?link=${CODE}`);
    const hash = new URL(link).hash;
    expect([linkFromHash(hash), boardNameFromHash(hash), linkFromHash(`${hash}&embed`)]).toEqual([{ code: CODE, embed: false }, "board:plan", { code: CODE, embed: true }]);
    expect([linkFromHash("#plan"), linkFromHash(`#plan?link=${CODE}x`), linkFromHash(`#a b?link=${CODE}`)]).toEqual([null, null, null]);
    expect(embedCode(link)).toContain(`src="https://board.test/#plan?link=${CODE}&amp;embed"`);
  });
});

describe("0000159 REQ-001: the door for a guest", () => {
  const open = (props: { embed?: boolean; person?: Partial<SyncAuth>; keep?: ReturnType<typeof createPassKeep> } = {}) => {
    const inside: SyncAuth[] = [];
    const [onMember, signIn, keep] = [vi.fn(), vi.fn(), props.keep ?? createPassKeep(memory)];
    const page = mount(createElement(GuestDoor, {
      base: BASE, boardName: "board:plan", link: { code: CODE, embed: props.embed ?? false }, keep, onMember, signIn,
      person: props.person ? { token: () => Promise.resolve("own"), onRefused: () => undefined, subject: "u1", name: "Ada", ...props.person } : undefined,
      children: (auth) => {
        inside.push(auth);
        return "the board";
      },
    }));
    page.text();
    const type = (field: string, value: string) => (page.named(field)?.["onChange"] as (e: unknown) => void)(event(value));
    const submit = async () => {
      (page.all((_, own) => own === "form")[0]?.["onSubmit"] as (e: unknown) => void)(event(""));
      await settle();
    };
    return { page, inside, onMember, signIn, keep, type, submit };
  };

  it("AC-2: asks for a name alone, lets the guest in, and remembers them", async () => {
    answers.mockReturnValue(pass());
    const store = memory();
    const keep = createPassKeep(() => store);
    const { page, inside, type, submit } = open({ keep });
    expect([page.has("guest-name"), page.has("guest-password")]).toEqual([true, false]);
    type("guest-name", "Ann ");
    await submit();
    expect(page.text()).toBe("the board");
    expect(answers).toHaveBeenCalledWith("guests", { code: CODE, name: "Ann " }, "POST");
    expect([inside.at(-1)?.subject, inside.at(-1)?.guest, inside.at(-1)?.keepsNoCopy, await inside.at(-1)?.token()]).toEqual(["guest:1", true, true, "t"]);
    // A reload opens the board at once, and another link asks with the name filled in.
    expect(open({ keep }).page.text()).toBe("the board");
    expect([keep.name(), keep.get("other")]).toEqual(["Ann", null]);
  });

  it("AC-3: asks for the password once the link needs it, and says when it is wrong", async () => {
    answers.mockReturnValueOnce("password-needed").mockReturnValueOnce("password-wrong").mockReturnValueOnce(pass());
    const { page, type, submit } = open();
    type("guest-name", "Ann");
    await submit();
    expect([page.has("guest-password"), page.text().includes("isn't right")]).toEqual([true, false]);
    type("guest-password", "river");
    await submit();
    expect(page.text()).toContain("This password isn't right.");
    type("guest-password", "ocean");
    await submit();
    expect([page.text(), answers.mock.calls.at(-1)?.[1]]).toEqual(["the board", { code: CODE, name: "Ann", password: "ocean" }]);
  });

  it("AC-4: a closed link and a lost server each say so", async () => {
    answers.mockReturnValueOnce("link-closed");
    const closed = open();
    await closed.submit();
    expect([closed.page.text().includes("closed or past its end"), closed.page.has("guest-enter")]).toEqual([true, false]);
    answers.mockImplementationOnce(() => {
      throw new Error("offline");
    });
    const offline = open();
    await offline.submit().catch(() => undefined);
    expect([offline.page.text().includes("can't reach the server"), offline.page.has("guest-enter")]).toEqual([true, true]);
    offline.page.click("sign-in");
    expect(offline.signIn).toHaveBeenCalled();
  });

  it("AC-4: a refused pass asks for another, and gives up when that fails at once", async () => {
    const store = memory();
    const keep = createPassKeep(() => store);
    keep.set(CODE, pass());
    answers.mockReturnValue(pass({ token: "t2" }));
    const { page, inside } = open({ keep });
    inside.at(-1)?.onRefused();
    await settle();
    expect([page.text(), await inside.at(-1)?.token(), answers.mock.calls[0]?.[1]]).toEqual(["the board", "t2", { code: CODE, name: "Ann" }]);
    inside.at(-1)?.onRefused();
    await settle();
    expect([page.text().includes("This board is closed to you"), keep.get(CODE), answers.mock.calls.length]).toEqual([true, null, 1]);
  });

  it("AC-5: a member enters as themselves, and another account becomes a guest by its own name", async () => {
    answers.mockReturnValueOnce({ role: "member" });
    const member = open({ person: {} });
    expect(member.page.text()).toBe("");
    await settle();
    expect([member.onMember.mock.calls.length, answers.mock.calls]).toEqual([1, [["boards/plan/access", undefined, "GET"]]]);
    answers.mockReturnValueOnce("not-a-member").mockReturnValueOnce(pass({ name: "Ada (guest)" }));
    const other = open({ person: {} });
    await settle();
    await settle();
    expect([other.page.text(), other.onMember.mock.calls.length, answers.mock.calls.at(-1)?.[1]]).toEqual(["the board", 0, { code: CODE, name: "Ada" }]);
  });

  it("REQ-004 AC-2: a board inside another site asks for no name", async () => {
    answers.mockReturnValueOnce("password-needed");
    const { page } = open({ embed: true });
    await settle();
    expect([page.has("guest-name"), page.has("guest-password"), page.has("sign-in")]).toEqual([false, true, false]);
  });

  it("AC-2: a pass past its end, and a browser without storage, count as none", () => {
    const keep = createPassKeep(memory);
    keep.set(CODE, pass({ expiresAt: new Date(0).toISOString() }));
    const none = createPassKeep(() => {
      throw new Error("refused");
    });
    none.set(CODE, pass());
    none.setName("Ann");
    none.drop(CODE);
    expect([keep.get(CODE), none.get(CODE), none.name()]).toEqual([null, null, ""]);
  });
});

describe("0000159 REQ-001: the link form of the owner", () => {
  const link = (more: Partial<BoardLink> = {}): BoardLink => ({ code: CODE, role: "viewer", hasPassword: false, expiresAt: null, ...more });
  const start = async (found: BoardLink | null, canEmbed = false) => {
    const client = { link: vi.fn(() => Promise.resolve(found)), saveLink: vi.fn((wish: LinkWish) => Promise.resolve(link({ role: wish.role, hasPassword: Boolean(wish.password) }))), closeLink: vi.fn(() => Promise.resolve()) };
    const page = mount(createElement(LinkPanel, { client, boardName: "board:plan", canEmbed }));
    page.text();
    await settle();
    const change = (name: string, value: unknown) => (page.named(name)?.["onChange"] as (e: unknown) => void)(event(value));
    const save = async () => {
      (page.all((_, own) => own === "form")[0]?.["onSubmit"] as (e: unknown) => void)(event(""));
      await settle();
    };
    return { client, page, change, save };
  };

  it("AC-1, AC-3: creates a link with a role, an end, and a password, then copies and closes it", async () => {
    const { client, page, change, save } = await start(null);
    expect([page.has("open-link"), page.has("close-link"), page.text().includes("Create a link")]).toEqual([false, false, true]);
    change("What people with the link can do", "commenter");
    change("link-days", "");
    change("link-locked", true);
    change("link-password", "ocean");
    await save();
    expect(client.saveLink).toHaveBeenCalledWith({ role: "commenter", expiresInDays: null, password: "ocean" });
    expect([page.named("open-link")?.["children"], page.named("link-password")?.["value"], page.has("copy-embed")]).toEqual([`https://board.test/#plan?link=${CODE}`, "", false]);
    page.click("copy-link");
    expect(copied).toHaveBeenCalledWith(`https://board.test/#plan?link=${CODE}`);
    page.click("close-link");
    await settle();
    expect([client.closeLink.mock.calls.length, page.has("open-link")]).toEqual([1, false]);
  });

  it("AC-1: shows the end of an open link, and says when a change fails", async () => {
    const { client, page, save } = await start(link({ hasPassword: true, role: "member", expiresAt: "2027-03-01T12:00:00Z" }));
    expect(page.text()).toMatch(/It ends on .*2027/);
    client.saveLink.mockRejectedValueOnce(new TokenApiError("auth-unavailable"));
    await save();
    expect([client.saveLink.mock.calls[0]?.[0], page.text().includes("didn't take the change")]).toEqual([{ role: "member", expiresInDays: 30 }, true]);
  });

  it("AC-3: an empty field keeps the password, and no tick takes it away", () => {
    expect([passwordWish(true, "ocean", true), passwordWish(true, "", true), passwordWish(false, "ocean", true), passwordWish(false, "", false)]).toEqual([{ password: "ocean" }, {}, { password: null }, {}]);
  });

  it("REQ-004 AC-2: offers the code for other sites only when some may show the page", async () => {
    const { page } = await start(link(), true);
    page.click("copy-embed");
    expect(copied.mock.calls[0]?.[0]).toMatch(/^<iframe src="/);
  });

  it("AC-1: a server without links offers no form", async () => {
    const client = { link: () => Promise.reject(new TokenApiError("links-off")), saveLink: vi.fn(), closeLink: vi.fn() };
    const page = mount(createElement(LinkPanel, { client, boardName: "board:plan", canEmbed: false }));
    page.text();
    await settle();
    expect(page.text()).toBe("");
  });

  it("0000162 REQ-004: a QR code holds the address and nothing else", () => {
    const code = (address: string) => mount(createElement(LinkCode, { address })).all((_, type) => type === "path")[0]?.["d"] as string;
    const address = `https://board.test/#plan?link=${CODE}`;
    const { data } = encode(address, { ecc: "M", border: 4 });
    expect(code(address).split("M")).toHaveLength(data.flat().filter(Boolean).length + 1);
    expect(code(address)).not.toBe(code(`${address}d`));
  });

  it("AC-1: the client calls the routes of the link", async () => {
    const client = createMemberClient(BASE, "board:plan", () => Promise.resolve("t"));
    answers.mockReturnValueOnce({ link: null }).mockReturnValueOnce({ link: link() }).mockReturnValueOnce(undefined);
    expect([await client.link(), await client.saveLink({ role: "viewer", expiresInDays: 1 }), await client.closeLink()]).toEqual([null, link(), undefined]);
    expect(answers.mock.calls).toEqual([["boards/plan/link", undefined, "GET"], ["boards/plan/link", { role: "viewer", expiresInDays: 1 }, "POST"], ["boards/plan/link", undefined, "DELETE"]]);
  });
});

describe("0000159 REQ-002: comments through the server", () => {
  const ada = { id: "u1", name: "Ada" };
  const start = (server: Partial<ThreadClient>) => {
    const doc = new Y.Doc();
    const comments = new BoardComments(doc, ada);
    comments.writeThrough({ start: vi.fn(), answer: vi.fn(), resolve: vi.fn(), remove: vi.fn(), ...server });
    return { doc, comments };
  };

  it("AC-2: a new thread opens once it arrives, and the page writes nothing itself", async () => {
    const server = { start: vi.fn(() => Promise.resolve("t1")) };
    const { doc, comments } = start(server);
    comments.begin({ x: 1, y: 2 }, undefined);
    expect([comments.send(" "), await comments.send("Why?"), listThreads(doc)]).toEqual([false, true, []]);
    expect(server.start).toHaveBeenCalledWith({ x: 1, y: 2, on: "" }, "Why?", []);
    const id = startThread(doc, { x: 1, y: 2, on: "" }, ada, "Why?", 1);
    server.start.mockResolvedValueOnce(id);
    comments.begin({ x: 1, y: 2 }, undefined);
    await comments.send("Why?");
    expect([comments.state.get().open, comments.state.get().draft]).toEqual([id, null]);
  });

  it("AC-2: answers, resolves, and deletes through the server", async () => {
    const done = () => Promise.resolve();
    const server = { answer: vi.fn(done), resolve: vi.fn(done), remove: vi.fn(done) };
    const { doc, comments } = start(server);
    const id = startThread(doc, { x: 0, y: 0, on: "" }, ada, "Why?", 1);
    comments.open(id);
    expect(await comments.send("Because")).toBe(true);
    comments.removeMessage(id, "m1");
    comments.resolve(id, true);
    expect([server.answer.mock.calls, server.remove.mock.calls, server.resolve.mock.calls]).toEqual([[[id, "Because", []]], [[id, "m1"]], [[id, true]]]);
    expect(listThreads(doc)[0]).toMatchObject({ resolved: false, messages: [{ text: "Why?" }] });
    comments.writeThrough(null);
    comments.resolve(id, true);
    expect(listThreads(doc)[0]?.resolved).toBe(true);
  });

  it("AC-2: words that the server didn't take stay in the field", async () => {
    const { comments } = start({ start: () => Promise.reject(new Error("offline")) });
    comments.begin({ x: 0, y: 0 }, undefined);
    expect([await comments.send("Why?"), comments.state.get().failed, comments.state.get().draft]).toEqual([false, true, { x: 0, y: 0, on: "" }]);
    comments.close();
    expect(comments.state.get().failed).toBe(false);
  });

  it("AC-2: a commenter takes the comment tool and no other", () => {
    const h = createHarness();
    const onComment = vi.fn();
    Object.assign(h.editor, { onComment });
    h.editor.setReadOnly(true);
    h.editor.setTool({ name: "comment" });
    expect(h.editor.state.get().tool.name).toBe("select");
    h.editor.mayComment = true;
    h.editor.setTool({ name: "note" });
    expect(h.editor.state.get().tool.name).toBe("select");
    h.key("c");
    h.drag([[120, 130]]);
    expect(onComment).toHaveBeenCalledWith({ x: 120, y: 130 }, undefined);
  });

  it("AC-2: the client calls the routes of the threads", async () => {
    const client = createThreadClient(BASE, "board:plan", () => Promise.resolve("t"));
    answers.mockReturnValueOnce({ id: "t1" });
    expect(await client.start({ x: 1, y: 2, on: "" }, "Hi", [])).toBe("t1");
    await client.answer("t1", "Yes", [ada]);
    await client.resolve("t1", true);
    await client.remove("t1", "m1");
    expect(answers.mock.calls).toEqual([
      ["boards/plan/threads", { x: 1, y: 2, on: "", text: "Hi", to: [] }, "POST"],
      ["boards/plan/threads/t1/messages", { text: "Yes", to: [ada] }, "POST"],
      ["boards/plan/threads/t1", { resolved: true }, "POST"],
      ["boards/plan/threads/t1/messages/m1", undefined, "DELETE"],
    ]);
  });
});

describe("0000159 REQ-004: who may frame the page", () => {
  const config = readFileSync(new URL("../nginx.conf", import.meta.url), "utf8");

  it("AC-1, AC-2: nobody without the setting, and the named sites with it", () => {
    expect([allowFraming(config, undefined), allowFraming(config, " ")]).toEqual([config, config]);
    expect(allowFraming(config, "https://a.example  http://localhost:9000")).toContain(`"frame-ancestors https://a.example http://localhost:9000" always;`);
  });

  it("AC-3: a bad site stops the build", () => {
    for (const site of ["a.example", "http://a.example", "https://a.example/", "https://a.example/x", "*", "'self'", "https://*.example;", 'https://a"b']) expect(() => embedOrigins(site)).toThrow("VITE_EMBED_ORIGINS");
    expect(() => allowFraming("server {}", "https://a.example")).toThrow("nginx.conf");
  });
});
