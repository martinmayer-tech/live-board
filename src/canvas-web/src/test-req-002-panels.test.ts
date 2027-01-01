import { MAX_TAGS, addItem, tagsOf, type BoardItem, type NewItem, type NoteItem } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionView } from "./board-session.ts";
import { FakeField, createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { NotePanel, ViewerLinks } from "./NotePanel.tsx";
import { TablePanel } from "./TablePanel.tsx";
import { TaskPanel } from "./TaskPanel.tsx";
import { VoteLayer } from "./vote-layer.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));

let h: Harness;
beforeEach(() => (h = createHarness()));
const at = { x: 0, y: 0, w: 200, h: 100 };
const add = (item: object) => addItem(h.doc, { ...at, ...item } as NewItem);
const call = (props: Record<string, unknown> | undefined, handler: string, event: object = {}) => (props?.[handler] as (e: unknown) => void)({ preventDefault: () => {}, ...event });
/** The panel for what the editor holds now. */
const panel = <P extends object>(component: (props: P) => unknown, props: () => P) => mount({ type: () => createElement(component as never, props()), props: {} });

describe("0000157 req-002-page-tests: the panel of a task", () => {
  const open = (...ids: string[]) => {
    h.editor.select(ids);
    return panel(TaskPanel, () => ({ editor: h.editor, items: h.editor.state.get().selected }));
  };
  const task = (id: string) => h.item(id) as BoardItem & { kind: "card" };

  it("AC-1: sets the status, the day, and the person of each chosen task", () => {
    add({ id: "a", kind: "card", person: "Ada", status: "doing" });
    add({ id: "b", kind: "card" });
    add({ id: "n", kind: "note", author: "Lin" });
    const view = open("a", "b");
    expect([view.named("status-doing")?.["aria-pressed"], view.named("task-person")?.["defaultValue"]]).toEqual([false, ""]);
    expect(view.all((_, type) => type === "option").map((option) => option["value"])).toEqual(["Ada", "Lin"]);
    view.click("status-done");
    call(view.named("task-due"), "onChange", { target: { value: "2027-03-04" } });
    call(view.named("task-person"), "onBlur", { target: { value: " Grace " } });
    for (const id of ["a", "b"]) expect(task(id)).toMatchObject({ status: "done", due: "2027-03-04", person: "Grace" });
    expect(view.named("status-done")?.["aria-pressed"]).toBe(true);
    call(view.saying("button", "No day"), "onClick");
    expect([task("a").due, view.saying("button", "No day")]).toEqual(["", undefined]);
  });

  it("AC-1: one press gives a task to the person, and the same name changes nothing", () => {
    add({ id: "a", kind: "card" });
    expect(open("a").has("task-me")).toBe(false);
    h.editor.writer = "Ada";
    const view = open("a");
    view.click("task-me");
    expect([task("a").person, view.has("task-me")]).toEqual(["Ada", false]);
    const set = vi.spyOn(h.editor, "setTask");
    call(view.named("task-person"), "onBlur", { target: { value: "Ada" } });
    expect(set).not.toHaveBeenCalled();
  });
});

describe("0000157 req-002-page-tests: the panel of a table", () => {
  it("AC-1: names the row and the column, and changes them", () => {
    add({ id: "t", kind: "table", cells: "a\tb" });
    h.editor.select(["t"]);
    const view = panel(TablePanel, () => ({ editor: h.editor, item: h.editor.state.get().selected[0] }));
    expect(view.text()).toContain("Row 1 of 1");
    expect(view.text()).toContain("Column 2 of 2");
    expect([view.named("deleteRow")?.["disabled"], view.named("deleteColumn")?.["disabled"]]).toEqual([true, false]);
    view.click("rowBelow");
    view.click("deleteColumn");
    expect(h.item("t")).toMatchObject({ cells: "a\n" });
    view.click("table-head");
    expect([h.item("t"), view.named("table-head")?.["aria-pressed"]]).toMatchObject([{ header: false }, false]);
    const width = vi.spyOn(h.editor, "widenColumn");
    view.click("narrower");
    view.click("wider");
    expect(width.mock.calls).toEqual([[-1], [1]]);
  });

  it("AC-1: shows nothing for another object", () => {
    add({ id: "c", kind: "card" });
    expect(panel(TablePanel, () => ({ editor: h.editor, item: h.item("c") })).text()).toBe("");
  });
});

describe("0000157 req-002-page-tests: the panel of a note", () => {
  const open = (...ids: string[]) => {
    h.editor.select(ids);
    return panel(NotePanel, () => ({ editor: h.editor, items: h.editor.state.get().selected }));
  };
  const tags = (id: string) => tagsOf((h.item(id) as NoteItem).tags);

  it("AC-1: puts a tag on notes, takes it off, and stops at the limit", () => {
    add({ id: "a", kind: "note", tags: "risk" });
    add({ id: "b", kind: "note" });
    const view = open("a", "b");
    const tag = () => view.named("tag");
    expect(tag()?.["aria-pressed"]).toBe(false);
    call(tag(), "onClick");
    expect([tags("b"), tag()?.["aria-pressed"]]).toEqual([["risk"], true]);
    call(tag(), "onClick");
    expect([tags("a"), tags("b")]).toEqual([[], []]);
    for (let i = 0; i < MAX_TAGS; i++) {
      call(view.named("new-tag"), "onChange", { target: { value: `t,${i}` } });
      call(view.all((_, type) => type === "form")[0], "onSubmit");
    }
    expect(tags("a")).toEqual(["t0", "t1", "t2", "t3", "t4"]);
    expect(view.named("new-tag")).toMatchObject({ value: "", disabled: true, placeholder: `A note holds ${MAX_TAGS} tags` });
  });

  it("AC-1: takes the names off the chosen notes", () => {
    add({ id: "a", kind: "note", author: "Ada" });
    add({ id: "b", kind: "note", author: "Lin" });
    const view = open("a", "b");
    expect(view.text()).toContain("Written by Ada, Lin");
    view.click("unsign");
    expect([h.item("a"), h.item("b"), view.has("unsign")]).toMatchObject([{ author: "" }, { author: "" }, false]);
  });

  it("AC-1: a person who only looks gets the links of one object", () => {
    add({ id: "a", kind: "note", text: "[Plan](https://a.example/p) and https://b.example" });
    add({ id: "b", kind: "note", text: "no link" });
    const view = panel(ViewerLinks, () => ({ editor: h.editor }));
    const links = () => view.all((props) => props["data-testid"] === "web-link").map((link) => [link["href"], link["rel"]]);
    expect(links()).toEqual([]);
    h.editor.select(["a"]);
    expect(links()).toEqual([["https://a.example/p", "noopener noreferrer"], ["https://b.example", "noopener noreferrer"]]);
    expect(view.text()).toBe("Plan (a.example)https://b.example");
    h.editor.select(["a", "b"]);
    expect(links()).toEqual([]);
  });
});

describe("0000157 req-002-page-tests: the dots of a vote", () => {
  it("AC-1: shows a person's own dots while the vote is open, and all of them after it", () => {
    add({ id: "a", kind: "note" });
    add({ id: "b", kind: "note", x: 400 });
    const made: (FakeField & { onclick?: () => void; disabled?: boolean; textContent?: string })[] = [];
    const taken: string[] = [];
    const layer = new VoteLayer({ append: (badge: FakeField) => made.push(badge) } as unknown as HTMLElement, (item) => taken.push(item.id));
    const draw = (open: boolean | null) =>
      layer.render(h.items(), { x: 0, y: 0, zoom: 2 }, { vote: open === null ? null : { open }, mine: new Map([["a", 2]]), totals: new Map([["a", 5], ["b", 1]]) } as unknown as SessionView);
    draw(true);
    expect(made.map(({ textContent, ariaLabel, disabled, style }) => [textContent, ariaLabel, disabled, style["transform"]])).toEqual([["2", "Your dots: 2. Take one back", false, "translate(400px, 0px) translate(-50%, -50%)"]]);
    made[0]?.onclick?.();
    expect(taken).toEqual(["a"]);
    draw(false);
    expect(made.map(({ textContent, ariaLabel, disabled }) => [textContent, ariaLabel, disabled])).toEqual([["5", "Dots: 5", true], ["1", "Dots: 1", true]]);
    draw(null);
    expect(made.map(({ removed }) => removed)).toEqual([true, true]);
    draw(false);
    layer.destroy();
    expect(made.slice(2).map(({ removed }) => removed)).toEqual([true, true]);
  });
});
