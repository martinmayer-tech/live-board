import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserManager } from "oidc-client-ts";
import { uncachedParts } from "./board-pictures.ts";
import { mount } from "./hook-runtime.ts";
import { isShared, setShared } from "./shared-computer.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));

const copies: string[] = [];
const provider = { unsyncedChanges: 0, isSynced: true, listeners: [] as { name: string; listener: () => void }[], authorizedScope: "read-write" };
vi.mock("y-indexeddb", () => ({
  IndexeddbPersistence: class {
    constructor(name: string) {
      copies.push(name);
    }
    clearData = () => Promise.resolve();
    destroy = () => Promise.resolve();
  },
}));
vi.mock("@hocuspocus/provider", () => ({
  HocuspocusProvider: class {
    awareness = null;
    constructor(readonly options: unknown) {}
    on = (name: string, listener: () => void) => void provider.listeners.push({ name, listener });
    get unsyncedChanges() {
      return provider.unsyncedChanges;
    }
    get authorizedScope() {
      return provider.authorizedScope;
    }
    destroy = () => {};
  },
}));

/** A browser store that a test can read. */
function store() {
  const kept = new Map<string, string>();
  return { kept, getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) };
}
const [local, session] = [store(), store()];
const page = new EventTarget();
vi.stubGlobal("localStorage", local);
vi.stubGlobal("sessionStorage", session);
vi.stubGlobal("window", page);
vi.stubGlobal("location", { origin: "https://board.test", hostname: "board.test", pathname: "/", hash: "#plan", search: "" });
const { SignedOut } = await import("./SignedOut.tsx");
const { createSync } = await import("./sync.ts");
const { useAuth } = await import("./auth.ts");

const auth = (keepsNoCopy: boolean) => ({ token: () => Promise.resolve("t"), subject: "ada", onRefused: () => {}, keepsNoCopy });
const closing = () => {
  const event = new Event("beforeunload", { cancelable: true });
  page.dispatchEvent(event);
  return event.defaultPrevented;
};

beforeEach(() => {
  local.kept.clear();
  session.kept.clear();
  copies.length = 0;
  provider.listeners.length = 0;
  provider.unsyncedChanges = 0;
  provider.authorizedScope = "read-write";
});

describe("req-003-shared-computer: a computer that other people use", () => {
  it("AC-1: the choice stays for the next person, until someone takes it back", () => {
    const view = mount(createElement(SignedOut, { startedElsewhere: false, signIn: () => {} }));
    const box = () => view.all((props) => props["data-testid"] === "shared-computer")[0] as { checked: boolean; onChange: (e: object) => void };
    expect(box().checked).toBe(false);
    box().onChange({ target: { checked: true } });
    expect([box().checked, isShared(() => local)]).toEqual([true, true]);
    box().onChange({ target: { checked: false } });
    expect([box().checked, isShared(() => local)]).toEqual([false, false]);
  });

  it("AC-1: a browser that keeps nothing shows the choice as off", () => {
    const refuse = () => {
      throw new Error("refused");
    };
    expect([isShared(refuse), setShared(refuse, true)]).toEqual([false, false]);
  });

  it("AC-1: a sign-in there asks for a password each time", async () => {
    const signinRedirect = vi.fn(() => Promise.resolve());
    const on = () => {};
    const events = Object.fromEntries(["UserLoaded", "UserUnloaded", "UserSignedOut", "SilentRenewError"].flatMap((name) => [[`add${name}`, on], [`remove${name}`, on]]));
    const manager = { getUser: () => Promise.resolve(null), signinRedirect, events, settings: {} } as unknown as UserManager;
    const Probe = () => {
      const state = useAuth(manager);
      return state.status === "signed-out" ? createElement("button", { "data-testid": "go", onClick: state.signIn }) : null;
    };
    const view = mount(createElement(Probe));
    view.text();
    await new Promise((resolve) => setTimeout(resolve, 0));
    view.click("go");
    setShared(() => local, true);
    view.click("go");
    expect(signinRedirect.mock.calls).toEqual([[{ state: { hash: "#plan" } }], [{ state: { hash: "#plan" }, prompt: "login" }]]);
  });

  it("AC-2: a board leaves no copy and no mark, and other computers keep both", () => {
    const kept = createSync("board:plan", auth(false));
    expect(copies).toHaveLength(1);
    kept.destroy();
    provider.listeners.length = 0;
    const shared = createSync("board:plan", auth(true));
    provider.authorizedScope = "readonly";
    for (const { name, listener } of provider.listeners) if (name === "authenticated") listener();
    expect(copies).toHaveLength(1);
    expect([local.kept.size, session.kept.size]).toEqual([0, 1]);
    shared.destroy();
  });

  it("AC-2: the browser asks before it closes on work that the server doesn't have", () => {
    const kept = createSync("board:plan", auth(false));
    provider.unsyncedChanges = 2;
    expect(closing()).toBe(false);
    kept.destroy();
    const shared = createSync("board:plan", auth(true));
    expect(closing()).toBe(true);
    provider.unsyncedChanges = 0;
    expect(closing()).toBe(false);
    provider.unsyncedChanges = 2;
    shared.destroy();
    expect(closing()).toBe(false);
  });

  it("AC-2: the browser caches no picture", async () => {
    const asked = vi.fn(() => Promise.resolve(new Response()));
    vi.stubGlobal("fetch", asked);
    await uncachedParts.fetch("/x", { headers: { a: "b" } });
    expect(asked).toHaveBeenCalledWith("/x", { headers: { a: "b" }, cache: "no-store" });
  });
});
