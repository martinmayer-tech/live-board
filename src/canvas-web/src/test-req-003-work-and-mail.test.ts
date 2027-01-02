import { addItem } from "board-model";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardComments } from "./board-comments.ts";
import type { MailState, Notice, Work } from "./board-notices.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { fakeNotices } from "./notices-fake.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));

const { deedsOf, WorkPanel } = await import("./WorkPanel.tsx");
const { MailChoice } = await import("./MailChoice.tsx");
const { Comments } = await import("./Comments.tsx");
const { StyleBar } = await import("./StyleBar.tsx");
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const call = (props: Record<string, unknown> | undefined, handler: string, event: object = {}) => (props?.[handler] as (e: unknown) => unknown)(event);
type View = ReturnType<typeof mount>;
const settled = async (view: View) => {
  view.text();
  await settle();
  return view.text();
};
let h: Harness;
beforeEach(() => {
  h = createHarness();
  vi.stubGlobal("window", { innerHeight: 800, innerWidth: 1200 });
  addItem(h.doc, { kind: "note", id: "n", x: 0, y: 0 });
});
afterEach(() => vi.unstubAllGlobals());

describe("0000164 REQ-003: who did what (ADR-0148)", () => {
  const row = (more: Partial<Work> = {}): Work => ({ id: "1", name: "Bo", added: 3, changed: 0, deleted: 0, items: ["n"], endedAt: new Date().toISOString(), ...more });

  it("AC-1: says what a person did", () => {
    expect([deedsOf(row()), deedsOf(row({ changed: 5 })), deedsOf(row({ changed: 5, deleted: 1 })), deedsOf(row({ added: 0 }))]).toEqual(["added 3", "added 3 and changed 5", "added 3, changed 5 and deleted 1", ""]);
  });

  it("AC-2: shows the objects that remain, and says when none does", async () => {
    const onClose = vi.fn();
    const work = vi.fn(() => Promise.resolve([row(), row({ id: "2", name: "Bea", items: ["gone"] })]));
    const view = mount(createElement(WorkPanel, { client: { work }, board: "a", editor: h.editor, onClose }));
    expect(view.text()).toContain("Loading the list");
    expect(await settled(view)).toContain("Boadded 3");
    const rows = () => view.all((props) => props["data-testid"] === "work-row");
    call(rows()[1], "onClick");
    expect([h.selected(), view.text().includes("None of these objects")]).toEqual([[], true]);
    call(rows()[0], "onClick");
    expect([h.selected(), view.text().includes("None of these objects")]).toEqual([["n"], false]);
    call(view.named("work"), "onKeyDown", { key: "a" });
    expect(onClose).not.toHaveBeenCalled();
    call(view.named("work"), "onKeyDown", { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("AC-1: says when nobody worked, and when the list didn't load", async () => {
    const show = (work: () => Promise<Work[]>) => settled(mount(createElement(WorkPanel, { client: { work }, board: "a", editor: h.editor, onClose: vi.fn() })));
    expect(await show(() => Promise.resolve([]))).toContain("Nobody has changed this board");
    expect(await show(() => Promise.reject(new Error("offline")))).toContain("didn't load");
  });
});

describe("0000164 REQ-001 AC-2: a person chooses their mail", () => {
  const show = async (mail: MailState | Error, chooseMail = vi.fn(() => Promise.resolve())) => {
    const view = mount(createElement(MailChoice, { client: fakeNotices({ mail: () => (mail instanceof Error ? Promise.reject(mail) : Promise.resolve(mail)), chooseMail }) }));
    return { view, chooseMail, text: await settled(view) };
  };

  it("shows nothing without mail on the server", async () => {
    expect([(await show({ on: false })).text, (await show(new Error("offline"))).text]).toEqual(["", ""]);
  });

  it("keeps the choice, and goes back when the server refuses", async () => {
    const { view, chooseMail, text } = await show({ on: true, choice: "soon", address: "ada@example.test" });
    expect(text).toContain("to ada@example.test");
    call(view.named("mail-choice"), "onChange", { target: { value: "daily" } });
    expect([view.named("mail-choice")?.["value"], chooseMail.mock.calls]).toEqual(["daily", [["daily"]]]);
    chooseMail.mockRejectedValueOnce(new Error("offline"));
    call(view.named("mail-choice"), "onChange", { target: { value: "never" } });
    expect(await settled(view)).toContain("didn't work");
    expect(view.named("mail-choice")?.["value"]).toBe("daily");
    expect((await show({ on: true, choice: "soon", address: null })).text).toContain("no confirmed address");
  });
});

describe("0000164 REQ-002 and REQ-004: calls and links on the board", () => {
  it("lists a call, shows its object, and follows the board", async () => {
    const notice = { board: "a", thread: "n", kind: "card", author: "Bo", words: "Ship it" } as Notice;
    const comments = new BoardComments(h.doc, { id: "me", name: "Ada" }, { board: "a", notices: fakeNotices({ list: () => Promise.resolve([notice]) }), people: () => Promise.resolve([]) });
    await comments.loadFresh();
    comments.showList(true);
    await settle();
    const view = mount(createElement(Comments, { comments, editor: h.editor }));
    expect(view.text()).toContain("Bo gave you a taskShip it");
    call(view.named("follow"), "onChange", { target: { checked: true } });
    expect(view.named("follow")?.["checked"]).toBe(true);
    view.click("call");
    expect([h.selected(), view.has("call")]).toEqual([["n"], false]);
    comments.destroy();
  });

  it("copies a link to one object, and offers none to a guest", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    h.editor.select(["n"]);
    const view = mount(createElement(StyleBar, { editor: h.editor }));
    expect(view.has("copy-place")).toBe(false);
    h.editor.linkTo = (id) => `link-${id}`;
    view.click("copy-place");
    expect(await settled(view)).toContain("Link copied");
    writeText.mockRejectedValueOnce(new Error("no"));
    view.click("copy-place");
    expect([await settled(view), writeText.mock.calls]).toEqual([expect.stringContaining("didn't allow"), [["link-n"], ["link-n"]]]);
  });
});
