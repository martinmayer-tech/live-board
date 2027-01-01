import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { TokenApiError, type AgentTokenRecord } from "./agent-tokens.ts";
import { mount } from "./hook-runtime.ts";
import { createRefusal } from "./notices.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
vi.mock("./board-view.ts", () => ({ BoardView: class {} }));
vi.mock("./AppSettings.tsx", () => ({ AppSettings: () => null }));

const person = { profile: { sub: "sub-1", name: "Ann" } };
const signedIn = { status: "signed-in", user: person, accessToken: () => Promise.resolve("t"), expire: vi.fn(), onRenewed: () => () => undefined, signOut: vi.fn() };
const session: { auth: unknown } = { auth: signedIn };
vi.mock("./auth.ts", async (original) => ({ ...(await original<object>()), createUserManager: () => ({}), useAuth: () => session.auth }));

const tokens = { list: vi.fn<() => Promise<AgentTokenRecord[]>>(), issue: vi.fn<(request: unknown) => Promise<unknown>>(), revoke: vi.fn<(id: string) => Promise<void>>() };
vi.mock("./agent-tokens.ts", async (original) => ({ ...(await original<object>()), createTokenClient: () => tokens }));

const state = { doc: new Y.Doc(), viewOnly: false, reapplied: null as number | null, refusal: createRefusal() };
vi.mock("./sync.ts", async (original) => ({
  ...(await original<object>()),
  createSync: () => ({
    doc: state.doc,
    provider: { on: () => undefined, off: () => undefined, awareness: null, configuration: { websocketProvider: { status: "connected" } } },
    refusal: state.refusal,
    viewOnly: () => state.viewOnly,
    subscribeViewOnly: () => () => undefined,
    reapplied: () => state.reapplied,
    subscribeReapplied: () => () => undefined,
    destroy: () => undefined,
  }),
  useConnectionStatus: () => "connected",
}));

vi.stubEnv("VITE_OIDC_AUTHORITY", "https://idp.test");
vi.stubEnv("VITE_SYNC_URL", "wss://sync.test");
const place = { origin: "https://board.test", protocol: "https:", hostname: "board.test", search: "", pathname: "/", hash: "#plan", href: "https://board.test/#plan" };
vi.stubGlobal("location", place);
vi.stubGlobal("window", new EventTarget());
vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible", title: "" }));
vi.stubGlobal("history", { replaceState: () => undefined });
vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => undefined });
vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ boards: [], notices: [], templates: [], members: [], invites: [], role: "owner" })));
const written = vi.fn();
vi.stubGlobal("navigator", { clipboard: { writeText: written } });
const { App } = await import("./App.tsx");
const { TokenPanel } = await import("./TokenPanel.tsx");
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const call = (props: Record<string, unknown> | undefined, handler: string, event: object = {}) => (props?.[handler] as (e: unknown) => void)({ preventDefault: () => undefined, ...event });

beforeEach(() => {
  session.auth = signedIn;
  place.hash = "#plan";
  Object.assign(state, { doc: new Y.Doc(), viewOnly: false, reapplied: null, refusal: createRefusal() });
  tokens.list.mockReset().mockResolvedValue([]);
  tokens.issue.mockReset();
  tokens.revoke.mockReset().mockResolvedValue(undefined);
});
const open = () => {
  const page = mount(createElement(App));
  page.text();
  return page;
};

describe("0000157 req-002-page-tests: the page of a signed-in person", () => {
  it("AC-2: waits for the sign-in, then asks for one", () => {
    session.auth = { status: "loading" };
    expect(open().text()).toBe("");
    session.auth = { status: "signed-out", startedElsewhere: false, signIn: vi.fn() };
    const page = open();
    expect([page.has("account-bar"), page.saying("button", "Sign in")]).toEqual([false, expect.anything()]);
  });

  it("AC-2: the home page has the person's name and a way out, and no panel of a board", () => {
    place.hash = "";
    const page = open();
    expect([page.has("user-name"), page.has("members-toggle"), page.has("token-toggle")]).toEqual([true, false, false]);
    expect(page.text()).toContain("Ann");
    page.click("sign-out");
    expect(signedIn.signOut).toHaveBeenCalled();
  });

  it("AC-2: a board shows one panel at a time, and an invite comes before the board", () => {
    const page = open();
    expect(page.has("empty-hint")).toBe(true);
    page.click("token-toggle");
    expect([page.has("token-panel"), page.named("token-toggle")?.["aria-expanded"]]).toEqual([true, true]);
    page.click("members-toggle");
    expect([page.has("token-panel"), page.named("members-toggle")?.["aria-expanded"]]).toEqual([false, true]);
    page.click("members-toggle");
    expect(page.named("members-toggle")?.["aria-expanded"]).toBe(false);
    place.hash = `#plan?invite=${"a".repeat(43)}`;
    expect(open().has("empty-hint")).toBe(false);
  });

  it("AC-2: a board tells of a refusal, a reset, and a view without rights", () => {
    state.viewOnly = true;
    state.reapplied = 2;
    const page = open();
    expect(page.text()).toContain("Nothing on this board yet");
    expect(page.has("reset-banner")).toBe(false);
    state.refusal.onAuthenticationFailed({ reason: "auth-unavailable" });
    expect(page.named("connection-banner")?.["data-kind"]).toBe("refused");
    Object.assign(state, { refusal: createRefusal() });
    state.refusal.onAuthenticationFailed({ reason: "not-a-member" });
    const closed = open();
    expect([closed.has("refused-page"), closed.has("connection-banner")]).toEqual([true, false]);
  });
});

describe("0000157 req-002-page-tests: the panel of agent tokens", () => {
  const record = (id: string, more: Partial<AgentTokenRecord> = {}): AgentTokenRecord => ({
    id, name: `agent ${id}`, boards: ["plan"], access: "read", createdAt: "2026-01-01T00:00:00Z", expiresAt: "2999-01-02T00:00:00Z", revokedAt: null, ...more,
  });
  const panel = async () => {
    const view = mount(createElement(TokenPanel, { accessToken: () => Promise.resolve("t"), boardName: "board:plan" }));
    view.text();
    await settle();
    return view;
  };
  const field = (view: Awaited<ReturnType<typeof panel>>, type: string, at = 0) => view.all((_, own) => own === type)[at];

  it("AC-2: lists live tokens alone, and revokes one", async () => {
    tokens.list.mockResolvedValue([record("a"), record("b", { revokedAt: "2026-02-01T00:00:00Z" }), record("c", { expiresAt: "2026-01-02T00:00:00Z" })]);
    const view = await panel();
    expect(view.all((_, type) => type === "li")).toHaveLength(1);
    expect(view.text()).toContain("agent a (read, plan) until 2999-01-02");
    tokens.list.mockResolvedValue([]);
    call(view.saying("button", "Revoke"), "onClick");
    await settle();
    expect([tokens.revoke.mock.calls, view.all((_, type) => type === "li")]).toEqual([[["a"]], []]);
  });

  it("AC-2: issues a token, shows it once, and copies it", async () => {
    tokens.issue.mockResolvedValue({ ...record("n"), token: "secret-words" });
    const view = await panel();
    call(field(view, "input"), "onChange", { target: { value: " Helper " } });
    call(field(view, "input", 1), "onChange", { target: { value: "plan, , other" } });
    call(field(view, "select"), "onChange", { target: { value: "write" } });
    call(field(view, "input", 2), "onChange", { target: { value: "7" } });
    call(field(view, "form"), "onSubmit");
    await settle();
    expect(tokens.issue).toHaveBeenCalledWith({ name: "Helper", boards: ["plan", "other"], access: "write", expiresInDays: 7 });
    expect([view.has("token-issued"), field(view, "input")?.["value"]]).toEqual([true, ""]);
    call(view.saying("button", "Copy"), "onClick");
    expect(written).toHaveBeenCalledWith("secret-words");
    call(view.saying("button", "Done"), "onClick");
    expect(view.text()).not.toContain("secret-words");
  });

  it("AC-2: says why the server refused", async () => {
    tokens.list.mockRejectedValue(new Error("offline"));
    const view = await panel();
    expect(view.text()).toContain("The server can't be reached.");
    tokens.issue.mockRejectedValue(new TokenApiError("too-many-tokens"));
    call(field(view, "form"), "onSubmit");
    await settle();
    expect(view.text()).toContain("You have 50 live tokens. Revoke one first.");
    tokens.revoke.mockRejectedValue(new TokenApiError("strange"));
    tokens.list.mockResolvedValue([record("a")]);
    const other = await panel();
    call(other.saying("button", "Revoke"), "onClick");
    await settle();
    expect(other.text()).toContain("The server refused the request (strange).");
  });
});
