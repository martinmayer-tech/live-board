import { addItem, type NewItem } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HIDDEN_TEXT } from "./board-session.ts";
import { commandsOf, searchCommands } from "./commands.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { replaceIn } from "./find-items.ts";
import { mount } from "./hook-runtime.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { FindBar } = await import("./FindBar.tsx");
const { Palette } = await import("./Palette.tsx");

const address = { hash: "#plan" };
let h: Harness;
beforeEach(() => {
  h = createHarness();
  address.hash = "#plan";
  vi.stubGlobal("location", address);
});
const add = (item: Partial<NewItem> & { kind: NewItem["kind"] }) => addItem(h.doc, { x: 0, y: 0, w: 100, h: 100, ...item } as NewItem);
const tag = (name: string) => (_: unknown, type: unknown) => type === name;
const call = (props: Record<string, unknown> | undefined, handler: string, event: object = {}) => (props?.[handler] as (e: unknown) => unknown)(event);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const textOf = (id: string) => (h.items().find((item) => item.id === id) as { text?: string }).text;

describe("0000168 REQ-002: other words in their place", () => {
  it("AC-1: changes the words of each kind, whatever their case, and keeps the rest", () => {
    const note = add({ kind: "note", text: "Plan the PLAN, planner" });
    const table = add({ kind: "table", cells: "plan\tb\nc\tPlan" } as never);
    const picture = add({ kind: "image", picture: "a".repeat(43), alt: "A plan" });
    add({ kind: "stamp", stamp: "👍" });
    const before = h.items();
    expect(h.editor.replace(before.map(({ id }) => id), " plan ", "Idea")).toBe(3);
    expect(textOf(note)).toBe("Idea the Idea, Ideaner");
    expect(h.items().find(({ id }) => id === table)).toMatchObject({ cells: "Idea\tb\nc\tIdea" });
    expect(h.items().find(({ id }) => id === picture)).toMatchObject({ alt: "A Idea" });
    h.editor.undo();
    expect(h.items()).toEqual(before);
  });

  it("AC-1: leaves locked objects, covered words, and what would grow too long", () => {
    const locked = add({ kind: "note", text: "plan", locked: true });
    const long = add({ kind: "note", text: `plan${"x".repeat(1990)}` });
    expect(h.editor.replace([locked, long], "plan", "a longer name for it")).toBe(0);
    expect(replaceIn({ ...(h.items()[1] as object), locked: true, text: HIDDEN_TEXT } as never, HIDDEN_TEXT, "x")).toBeUndefined();
    expect(replaceIn(h.items()[1] as never, "  ", "x")).toBeUndefined();
    h.editor.setReadOnly(true);
    expect(h.editor.replace([long], "plan", "x")).toBe(0);
    expect(textOf(long)).toMatch(/^plan/);
  });

  it("AC-1: a letter that grows in lower case moves no place", () => {
    const id = add({ kind: "note", text: "İİ plan" });
    h.editor.replace([id], "PLAN", "x");
    expect(textOf(id)).toBe("İİ x");
  });

  it("AC-1: the bar changes one after the other, or all", () => {
    const ids = [0, 100, 200].map((y) => add({ kind: "note", y, text: "old words" }));
    h.editor.showPanel("find");
    const view = mount(createElement(FindBar, { editor: h.editor }));
    const at = (id: string) => [...view.all(tag("input")), ...view.all(tag("button"))].find((props) => props["data-testid"] === id);
    const said = () => view.all(tag("span")).find((props) => props["data-testid"] === "find-count")?.["children"];
    call(at("find-words"), "onChange", { target: { value: "old" } });
    call(at("replace-words"), "onChange", { target: { value: "new" } });
    expect([at("replace-one")?.["disabled"], at("replace-all")?.["disabled"]]).toEqual([true, false]);
    call(at("find-next"), "onClick");
    call(at("replace-one"), "onClick");
    expect(ids.map(textOf)).toEqual(["new words", "old words", "old words"]);
    expect(said()).toBe("1 changed");
    call(at("replace-one"), "onClick");
    expect(ids.map(textOf)).toEqual(["new words", "new words", "old words"]);
    call(at("replace-all"), "onClick");
    expect([...ids.map(textOf), said()]).toEqual(["new words", "new words", "new words", "1 changed"]);
  });

  it("AC-1: a person who only looks gets no field for it", () => {
    h.editor.setReadOnly(true);
    h.editor.showPanel("find");
    expect(mount(createElement(FindBar, { editor: h.editor })).all(tag("input"))).toHaveLength(1);
  });
});

describe("0000168 REQ-002: one list of commands", () => {
  const names = (query: string, boards: { id: string; title: string; at: number }[] = []) => searchCommands(h.editor, commandsOf(h.editor, [], true), boards, query).map(({ title, commands }) => [title, commands.map(({ label }) => label)]);

  it("AC-2: words narrow the actions, the objects, and the boards, with the best name first", () => {
    add({ kind: "note", text: "Zoom with Ada" });
    expect(names("zoom", [{ id: "z", title: "Zoom calls", at: 0 }, { id: "y", title: "", at: 0 }])).toEqual([
      ["Actions", ["Zoom to 100%", "Zoom in", "Zoom out", "Show the whole board"]],
      ["On this board", ["Sticky note: Zoom with Ada"]],
      ["Boards", ["Zoom calls"]],
    ]);
    expect(names("untitled", [{ id: "y", title: "", at: 0 }])).toEqual([["Boards", ["Untitled board"]]]);
    expect(names("board whole")).toEqual([["Actions", ["Show the whole board"]]]);
    expect(names("nothing at all")).toEqual([]);
    expect(names("").map(([title]) => title)).toEqual(["Actions"]);
  });

  it("AC-2: offers only what a person can do now", () => {
    const ids = () => commandsOf(h.editor).map(({ id }) => id);
    for (const missing of ["undo", "duplicate", "play", "plan-lanes", "group", "zoom-selection", "new-board"]) expect(ids()).not.toContain(missing);
    const [one, two] = [add({ kind: "card", text: "Do" }), add({ kind: "frame", x: 300, text: "F" })];
    h.editor.select([one, two]);
    for (const there of ["duplicate", "play", "plan-lanes", "group", "zoom-selection"]) expect(ids()).toContain(there);
    h.editor.setReadOnly(true);
    for (const missing of ["tool-note", "delete", "templates", "shape-rect"]) expect(ids()).not.toContain(missing);
    expect(ids()).toContain("find");
  });

  it("AC-2: each command does its work", () => {
    const one = add({ kind: "card", text: "Do" });
    const run = (id: string) => commandsOf(h.editor, [], true).find((command) => command.id === id)?.run();
    const state = () => h.editor.state.get();
    for (const name of ["note", "pen", "highlighter", "eraser", "hand"]) {
      run(`tool-${name}`);
      expect(state().tool.name).toBe(name);
    }
    run("shape-diamond");
    expect(state().tool).toEqual({ name: "shape", shape: "diamond" });
    for (const panel of ["find", "share", "layers", "present", "talk"] as const) {
      run(panel);
      expect(state().panel).toBe(panel);
    }
    add({ kind: "frame", x: 300, text: "F" });
    for (const [id, dialog] of [["templates", "gallery"], ["diagram", "diagram"], ["list", "list"], ["play", "play"]] as const) {
      run(id);
      expect(state().dialog).toBe(dialog);
    }
    run("map");
    expect(state().map).toBe(true);
    run("keys");
    expect(state().help).toBe(true);
    for (const view of ["lanes", "table", "time"]) {
      run(`plan-${view}`);
      expect(state().plan).toBe(view);
    }
    h.editor.select([one]);
    for (const id of ["lock", "front", "back", "zoom-selection", "zoom-in", "zoom-out", "zoom-reset", "fit"]) run(id);
    expect(h.items().find(({ id }) => id === one)).toMatchObject({ locked: true });
    run("undo");
    run("redo");
    const other = add({ kind: "note", text: "x" });
    h.editor.select([other]);
    run("duplicate");
    expect(h.items()).toHaveLength(4);
    run("delete");
    expect(h.items()).toHaveLength(3);
    h.editor.select([other, one]);
    run("group");
    run("tidy");
    run("home");
    expect(address.hash).toBe("");
    run("new-board");
    expect(address.hash).toMatch(/^#.+/);
  });

  it("AC-2: Ctrl+K opens the list from the board, and the keyboard alone runs a choice", async () => {
    const note = add({ kind: "note", x: 5000, text: "Far away" });
    h.key("k", { ctrlKey: true });
    expect(h.editor.state.get().panel).toBe("commands");
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    (document as unknown as { getElementById: () => null }).getElementById = () => null;
    const loadBoards = () => Promise.resolve([{ id: "other", title: "Far board", at: 0 }]);
    const open = () => {
      h.editor.showPanel("commands");
      return mount(createElement(Palette, { editor: h.editor, loadBoards }));
    };
    let view = open();
    view.has("palette");
    await settle();
    const input = () => view.all(tag("input"))[0];
    const key = (name: string) => call(input(), "onKeyDown", { key: name, nativeEvent: { isComposing: false }, preventDefault: () => {} });
    call(input(), "onChange", { target: { value: "far" } });
    expect(input()?.["aria-activedescendant"]).toBe(`command-item-${note}`);
    key("ArrowDown");
    expect(input()?.["aria-activedescendant"]).toBe("command-board-other");
    key("ArrowDown");
    key("ArrowUp");
    key("x");
    key("Enter");
    expect([address.hash, h.editor.state.get().panel]).toEqual(["other", null]);
    view = open();
    call(input(), "onChange", { target: { value: "far away" } });
    key("Enter");
    expect(h.editor.state.get().selected.map(({ id }) => id)).toEqual([note]);
    view = open();
    call(input(), "onChange", { target: { value: "qqq" } });
    key("Enter");
    expect(h.editor.state.get().panel).toBe("commands");
    call(view.all(tag("dialog"))[0], "onClose");
    expect(h.editor.state.get().panel).toBeNull();
  });
});
