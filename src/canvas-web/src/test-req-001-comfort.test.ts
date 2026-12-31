import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "./hook-runtime.ts";
import { AppInstall, keepPage } from "./install-app.ts";
import { ThemeChoice } from "./theme.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));

/** A page with its own storage, and tabs that share it. */
function tabs(kept: string | null = null) {
  const listeners: (() => void)[] = [];
  const storage = { getItem: () => kept, setItem: (_key: string, value: string) => void (kept = value) };
  const open = () => {
    const root: { dataset: DOMStringMap } = { dataset: {} };
    return { root, choice: new ThemeChoice({ root, storage: () => storage, onStorage: (listener) => void listeners.push(listener) }) };
  };
  return { open, tell: () => listeners.forEach((listener) => listener()) };
}

describe("0000156 REQ-001: the colours of the page", () => {
  it("AC-1: follows the computer until the person chooses, and keeps the choice", () => {
    const { open, tell } = tabs();
    const [here, there] = [open(), open()];
    expect([here.root.dataset, here.choice.state.get().theme]).toEqual([{}, "system"]);
    here.choice.choose("dark");
    expect([here.root.dataset, open().root.dataset]).toEqual([{ theme: "dark" }, { theme: "dark" }]);
    expect(there.root.dataset).toEqual({});
    tell();
    expect(there.root.dataset).toEqual({ theme: "dark" });
    here.choice.choose("system");
    expect([here.root.dataset, open().choice.state.get().theme]).toEqual([{}, "system"]);
  });

  it("AC-1: reads no other value, and works without storage", () => {
    expect(tabs("pink").open().choice.state.get().theme).toBe("system");
    const root: { dataset: DOMStringMap } = { dataset: {} };
    const choice = new ThemeChoice({ root, storage: () => { throw new Error("off"); }, onStorage: () => {} });
    expect(choice.state.get().theme).toBe("system");
    choice.choose("light");
    expect(root.dataset).toEqual({ theme: "light" });
  });
});

describe("0000156 REQ-002: the app", () => {
  const listeners: Record<string, (event: object) => void> = {};
  const target = { addEventListener: (type: string, listener: (event: object) => void) => void (listeners[type] = listener) } as unknown as Window;
  const offer = () => {
    const event = { preventDefault: vi.fn(), prompt: vi.fn(() => Promise.resolve()) };
    listeners["beforeinstallprompt"]?.(event);
    return event;
  };

  it("AC-2: offers the install once for each time that the browser allows it", async () => {
    const app = new AppInstall(target);
    expect(app.state.get().offered).toBe(false);
    const event = offer();
    expect([app.state.get().offered, event.preventDefault.mock.calls.length]).toEqual([true, 1]);
    await app.install();
    await app.install();
    expect([app.state.get().offered, event.prompt.mock.calls.length]).toEqual([false, 1]);
    offer();
    listeners["appinstalled"]?.({});
    expect(app.state.get().offered).toBe(false);
  });

  it("AC-2: the settings change the colours, and show the button only when it works", async () => {
    vi.stubGlobal("window", target);
    vi.stubGlobal("document", { documentElement: { dataset: {} } });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    const { AppSettings, appSettings } = await import("./AppSettings.tsx");
    const view = mount(createElement(AppSettings));
    expect([view.has("install"), view.named("theme")?.["value"]]).toEqual([false, "system"]);
    (view.named("theme")?.["onChange"] as (e: unknown) => void)({ target: { value: "dark" } });
    expect([view.named("theme")?.["value"], appSettings().theme.state.get().theme]).toEqual(["dark", "dark"]);
    const event = offer();
    view.click("install");
    expect([event.prompt.mock.calls.length, view.has("install")]).toEqual([1, false]);
    vi.unstubAllGlobals();
  });

  it("REQ-003 AC-1: only the built page takes the worker, and works without it", async () => {
    const register = vi.fn(() => Promise.reject(new Error("private window")));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const target = { serviceWorker: { register } } as never;
    keepPage(false, target);
    keepPage(true, {});
    expect(register).not.toHaveBeenCalled();
    keepPage(true, target);
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(register).toHaveBeenCalledWith("/sw.js");
    warn.mockRestore();
  });
});

describe("0000156 REQ-003: the worker of the built page", () => {
  type Handler = (event: object) => void;
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, Map<string, string>>();
  const claim = vi.fn(() => Promise.resolve());
  const network = vi.fn<(request: Request) => Promise<Response>>();
  const pathOf = (request: Request | string) => new URL(typeof request === "string" ? request : request.url, "https://board.example").pathname;

  beforeEach(async () => {
    stores.clear();
    stores.set("live-board-page-old", new Map()).set("other", new Map());
    network.mockReset();
    vi.stubGlobal("fetch", network);
    vi.stubGlobal("Request", class { url: string; constructor(path: string) { this.url = `https://board.example${path}`; } });
    vi.stubGlobal("caches", {
      open: (name: string) => {
        const store = stores.get(name) ?? new Map<string, string>();
        stores.set(name, store);
        return Promise.resolve({
          addAll: (requests: Request[]) => Promise.resolve(requests.forEach((request) => store.set(pathOf(request), `kept ${pathOf(request)}`))),
          match: (path: string) => Promise.resolve(store.has(path) ? new Response(store.get(path)) : undefined),
        });
      },
      keys: () => Promise.resolve([...stores.keys()]),
      delete: (name: string) => Promise.resolve(stores.delete(name)),
    });
    vi.stubGlobal("self", { __KEPT_FILES__: { version: "new", files: ["/", "/assets/a.js"] }, location: { origin: "https://board.example" }, clients: { claim }, addEventListener: (type: string, handler: Handler) => void (handlers[type] = handler) });
    vi.resetModules();
    await import("./offline-worker.ts");
    await wait("install");
  });
  const wait = async (type: string) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers[type]?.({ waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  };
  /** The answer of the worker, or undefined where it leaves the request alone. */
  const ask = async (url: string, method = "GET") => {
    let answer: Promise<Response> | undefined;
    handlers["fetch"]?.({ request: { url, method }, respondWith: (promise: Promise<Response>) => (answer = promise) });
    return answer && (await (await answer).text());
  };

  it("AC-1: keeps the files of the page, and drops those of an older one alone", async () => {
    await wait("activate");
    expect([...stores.keys()]).toEqual(["other", "live-board-page-new"]);
    expect([...(stores.get("live-board-page-new")?.keys() ?? [])]).toEqual(["/", "/assets/a.js"]);
    expect(claim).toHaveBeenCalled();
  });

  it("AC-2: asks the network for the page first, and uses its own copy without a network or a server", async () => {
    network.mockResolvedValueOnce(new Response("newest"));
    expect(await ask("https://board.example/?code=1")).toBe("newest");
    network.mockRejectedValueOnce(new Error("offline"));
    expect(await ask("https://board.example/")).toBe("kept /");
    network.mockResolvedValueOnce(new Response("down", { status: 502 }));
    expect(await ask("https://board.example/")).toBe("kept /");
    stores.clear();
    network.mockResolvedValueOnce(new Response("down", { status: 502 }));
    expect(await ask("https://board.example/")).toBe("down");
  });

  it("AC-2: serves its own files, and leaves every other request alone", async () => {
    expect(await ask("https://board.example/assets/a.js")).toBe("kept /assets/a.js");
    expect(network).not.toHaveBeenCalled();
    stores.clear();
    network.mockResolvedValueOnce(new Response("fetched"));
    expect(await ask("https://board.example/assets/a.js")).toBe("fetched");
    for (const url of ["https://board.example/api/v1/boards", "https://sync.example/", "https://board.example/assets/b.js"]) expect(await ask(url)).toBeUndefined();
    expect(await ask("https://board.example/", "POST")).toBeUndefined();
  });
});
