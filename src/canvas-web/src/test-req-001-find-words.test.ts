import { addItem, type NewItem } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HIDDEN_TEXT } from "./board-session.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { findItems } from "./find-items.ts";
import { mount } from "./hook-runtime.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { FindBar } = await import("./FindBar.tsx");

let h: Harness;
beforeEach(() => {
  h = createHarness();
});
const add = (item: Partial<NewItem> & { kind: NewItem["kind"] }) => addItem(h.doc, { x: 0, y: 0, w: 100, h: 100, ...item } as NewItem);
const call = (props: Record<string, unknown> | undefined, handler: string, event: object = {}) => (props?.[handler] as (e: unknown) => void)(event);
const key = (name: string, more: object = {}) => ({ key: name, shiftKey: false, nativeEvent: { isComposing: false }, preventDefault: () => {}, ...more });

describe("req-001-find-words: which objects hold the words", () => {
  const found = (query: string) => findItems(h.items(), query).map((item) => item.id);

  it("AC-1: finds words in every kind of object, in reading order", () => {
    const low = add({ kind: "note", y: 500, text: "Plan B" });
    const right = add({ kind: "shape", x: 300, text: "the plan" });
    const left = add({ kind: "text", x: 10, text: "PLANS" });
    const frame = add({ kind: "frame", y: 100, text: "Planning" });
    const picture = add({ kind: "image", y: 200, picture: "a".repeat(43), alt: "A plan of the house" });
    add({ kind: "stamp", stamp: "👍" });
    add({ kind: "note", text: "nothing" });
    expect(found("plan")).toEqual([left, right, frame, picture, low]);
  });

  it("AC-1: case, accents, and extra spaces make no difference", () => {
    const id = add({ kind: "note", text: "Meet at the\nCafé  Noir" });
    for (const query of ["cafe noir", "CAFÉ", "  the café "]) expect(found(query)).toEqual([id]);
    expect(found("noir café")).toEqual([]);
    expect(found("  ")).toEqual([]);
  });

  it("AC-3: the cover of a private note is no match", () => {
    add({ kind: "note", text: HIDDEN_TEXT, locked: true });
    const open = add({ kind: "note", text: "private jet" });
    expect(found("private")).toEqual([open]);
  });
});

describe("req-001-find-words: the search bar", () => {
  const start = () => {
    const view = mount(createElement(FindBar, { editor: h.editor }));
    const type = (value: string) => call(view.named("find-words"), "onChange", { target: { value } });
    const press = (name: string, more: object = {}) => call(view.named("find-words"), "onKeyDown", key(name, more));
    const count = () => view.named("find-count")?.["children"];
    return { view, type, press, count };
  };

  it("AC-2: Enter goes from one match to the next, and around", () => {
    const [a, b] = [add({ kind: "note", x: 5000, text: "red one" }), add({ kind: "note", x: 9000, text: "red two" })];
    const { view, type, press, count } = start();
    expect(view.has("find-bar")).toBe(false);
    expect(h.key("f", { ctrlKey: true })).toBe(true);
    expect(view.has("find-bar")).toBe(true);
    expect(count()).toBe("");
    type("red");
    expect([count(), h.selected()]).toEqual(["2 found", []]);
    press("x");
    press("Enter", { nativeEvent: { isComposing: true } });
    expect(h.selected()).toEqual([]);
    press("Enter");
    expect([count(), h.selected()]).toEqual(["1 of 2", [a]]);
    const { x, zoom } = h.camera();
    expect(x + 400 / zoom).toBeCloseTo(5050);
    press("Enter");
    expect([count(), h.selected()]).toEqual(["2 of 2", [b]]);
    press("Enter");
    expect(h.selected()).toEqual([a]);
    press("Enter", { shiftKey: true });
    expect(h.selected()).toEqual([b]);
    view.click("Previous");
    expect(h.selected()).toEqual([a]);
    type("blue");
    expect(count()).toBe("Nothing found");
    press("Enter");
    expect(h.selected()).toEqual([a]);
    expect(view.named("find-next")?.["disabled"]).toBe(true);
  });

  it("AC-2: the search starts from its end with Shift, and Escape closes it", () => {
    add({ kind: "note", text: "red" });
    const last = add({ kind: "note", y: 900, text: "red" });
    const { view, type, press } = start();
    h.editor.showPanel("find");
    type("red");
    press("Enter", { shiftKey: true });
    expect(h.selected()).toEqual([last]);
    call(view.named("find-bar"), "onKeyDown", key("a"));
    expect(view.has("find-bar")).toBe(true);
    call(view.named("find-bar"), "onKeyDown", key("Escape"));
    expect(view.has("find-bar")).toBe(false);
  });

  it("AC-2: a viewer finds words too", () => {
    const id = add({ kind: "note", text: "red" });
    h.editor.setReadOnly(true);
    const { type, press } = start();
    h.key("f", { metaKey: true });
    type("red");
    press("Enter");
    expect(h.selected()).toEqual([id]);
  });
});
