import { addItem, itemsToJson } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TokenApiError } from "./agent-tokens.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { Store } from "./board-state.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { createTemplateClient, whyNotKept, type TemplateClient } from "./own-templates.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));

const saved: Blob[] = [];
vi.mock("./board-export.ts", async (original) => ({ ...(await original<object>()), saveFile: (blob: Blob) => void saved.push(blob) }));
vi.mock("./item-text.ts", async (original) => ({ ...(await original<object>()), measureText: (text: string) => text.length * 8 }));
vi.mock("./pdf-file.ts", async (original) => ({ ...(await original<object>()), jpegOf: () => Promise.resolve({ jpeg: new Uint8Array(4), pixels: { w: 2, h: 2 } }) }));
const { OwnTemplates } = await import("./OwnTemplates.tsx");
const { ShareMenu } = await import("./ShareMenu.tsx");

let h: Harness;
let client: { [K in keyof TemplateClient]: ReturnType<typeof vi.fn<TemplateClient[K]>> };
beforeEach(() => {
  h = createHarness();
  saved.length = 0;
  client = {
    list: vi.fn(() => Promise.resolve([{ id: "t1", name: "Our retro", createdAt: "" }, { id: "t2", name: "Plan", createdAt: "" }])),
    add: vi.fn(() => Promise.resolve()),
    file: vi.fn(() => Promise.resolve(itemsToJson(h.items()))),
    remove: vi.fn(() => Promise.resolve()),
    ofSpace: vi.fn(() => client),
    spaces: vi.fn(() => Promise.resolve([])),
  };
});
const note = (text: string, x = 0) => addItem(h.doc, { kind: "note", x, y: 0, w: 100, h: 100, text });

describe("0000155 REQ-001: the client", () => {
  it("AC-1: lists, adds, reads, and deletes", async () => {
    const answers = [Response.json({ templates: [{ id: "t", name: "n", createdAt: "" }] }), Response.json({}, { status: 201 }), Response.json({ file: "{}" }), new Response(null, { status: 204 })];
    const fetchFn = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => Promise.resolve(answers.shift() as Response));
    const own = createTemplateClient("http://sync.test", () => Promise.resolve("person"), fetchFn);
    expect(await own.list()).toEqual([{ id: "t", name: "n", createdAt: "" }]);
    await own.add("n", "{}");
    expect(await own.file("t")).toBe("{}");
    await own.remove("t");
    expect(fetchFn.mock.calls.map(([url, init]) => [url.slice(16), init?.method])).toEqual([["/api/v1/templates", "GET"], ["/api/v1/templates", "POST"], ["/api/v1/templates/t", "GET"], ["/api/v1/templates/t", "DELETE"]]);
    expect(fetchFn.mock.calls[1]?.[1]?.body).toBe('{"name":"n","file":"{}"}');
  });

  it("AC-2: says why the server keeps no template", () => {
    expect(whyNotKept(new TokenApiError("too-many-templates"))).toContain("30 templates");
    expect(whyNotKept(new TokenApiError("body-too-large"))).toContain("too large");
    expect(whyNotKept(new Error("offline"))).toBe("That didn't work. Try again soon.");
  });
});

describe("0000155 REQ-001: the gallery", () => {
  const onPick = vi.fn<(name: string, file: string) => void>();
  const own = (search = "") => mount(createElement(OwnTemplates, { client, search, onPick }));

  it("AC-3: shows the person's own templates, uses one, and deletes one after a question", async () => {
    note("kept");
    const page = own();
    await vi.waitFor(() => expect(page.text()).toContain("Our retro"));
    await vi.waitFor(() => expect(page.named("own-template")?.["disabled"]).toBe(false));
    page.click("own-template");
    expect(onPick).toHaveBeenCalledWith("Our retro", itemsToJson(h.items()));
    page.click("template-remove");
    expect(client.remove).not.toHaveBeenCalled();
    page.click("template-remove-yes");
    await vi.waitFor(() => expect(page.text()).not.toContain("Our retro"));
    expect(client.remove).toHaveBeenCalledWith("t1");
  });

  it("AC-3: follows the search", async () => {
    const page = own("plan");
    await vi.waitFor(() => expect(page.text()).toContain("Plan"));
    expect(page.text()).not.toContain("Our retro");
  });

  it("AC-3: shows no group without a match", async () => {
    const page = own("zebra");
    expect(page.has("own-templates")).toBe(false);
    await vi.waitFor(() => expect(client.list).toHaveBeenCalled());
    await Promise.resolve();
    expect(page.has("own-templates")).toBe(false);
  });

  it("AC-3: says so when a list or a file doesn't load", async () => {
    client.file.mockRejectedValue(new Error("offline"));
    const page = own();
    await vi.waitFor(() => expect(page.text()).toContain("That didn't work"));
    client.list.mockRejectedValue(new Error("offline"));
    const other = own();
    await vi.waitFor(() => expect(other.text()).toContain("didn't load"));
  });
});

describe("0000155: the save menu", () => {
  const pictures = { state: new Store({ loaded: 0, busy: 0, notice: "" }), blobOf: () => Promise.resolve(undefined), addressOf: () => undefined } as unknown as BoardPictures;
  const share = (templates?: TemplateClient) => {
    const snapshot = vi.fn(() => Promise.resolve(new Blob(["png"])));
    const page = mount(createElement(ShareMenu, { editor: h.editor, pictures, snapshot, name: "board-x", title: () => "Plan", onCopy: () => {}, templates }));
    page.click("share");
    return { page, snapshot };
  };
  const type = (page: ReturnType<typeof mount>, value: string) => (page.named("template-name")?.["onChange"] as (e: unknown) => void)({ target: { value } });
  const submit = (page: ReturnType<typeof mount>) => (page.saying("form", "Name of the template")?.["onSubmit"] as (e: unknown) => void)({ preventDefault: () => {} });

  it("REQ-001 AC-2: keeps the selection under a name, and says why not", async () => {
    const id = note("kept");
    note("left out", 300);
    h.editor.select([id]);
    const { page } = share(client);
    page.click("keep-template");
    submit(page);
    expect(client.add).not.toHaveBeenCalled();
    type(page, " Retro ");
    submit(page);
    await vi.waitFor(() => expect(page.text()).toContain("under Yours"));
    const [name, file] = client.add.mock.calls[0] ?? [];
    expect([name, file?.includes("kept"), file?.includes("left out")]).toEqual(["Retro", true, false]);
    client.add.mockRejectedValue(new TokenApiError("too-many-templates"));
    page.click("keep-template");
    type(page, "More");
    submit(page);
    await vi.waitFor(() => expect(page.text()).toContain("30 templates"));
  });

  it("REQ-001 AC-2: offers no template without a sign-in", () => {
    note("one");
    expect(share().page.has("keep-template")).toBe(false);
  });

  it("REQ-002 AC-2: makes a page for each frame, for the chosen frames, or for the drawing", async () => {
    const count = async (): Promise<number> => {
      const before = saved.length;
      const { page, snapshot } = share();
      page.click("save-pdf");
      await vi.waitFor(() => expect(saved).toHaveLength(before + 1));
      expect(await saved.at(-1)?.text()).toContain(`/Count ${snapshot.mock.calls.length} `);
      return snapshot.mock.calls.length;
    };
    const id = note("one");
    expect(await count()).toBe(1);
    const frames = [0, 500, 1000].map((x) => addItem(h.doc, { kind: "frame", x, y: 300, w: 200, h: 200, text: "" } as never));
    expect(await count()).toBe(3);
    h.editor.select(frames.slice(0, 2));
    expect(await count()).toBe(2);
    h.editor.select([frames[0] ?? "", id]);
    expect(await count()).toBe(1);
  });
});
