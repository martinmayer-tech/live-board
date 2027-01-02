import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardPictures } from "./board-pictures.ts";
import { Store } from "./board-state.ts";
import { diagramItems } from "./diagram-items.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { itemsFromText } from "./paste-text.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
vi.mock("./item-text.ts", async (original) => ({ ...(await original<object>()), measureText: (text: string) => text.length * 8 }));
const { ToolRail } = await import("./ToolRail.tsx");

let h: Harness;
beforeEach(() => {
  h = createHarness();
});
const kinds = () => h.items().map((item) => item.kind).sort();

describe("req-002-diagram-page: people draw a flowchart from text", () => {
  it("AC-3: a pasted flowchart becomes boxes and links, and other text stays text", () => {
    const paste = (text: string) => h.editor.pasteFrom({ getData: (type: string) => (type === "text/plain" ? text : "") } as unknown as DataTransfer);
    expect(paste("flowchart LR\n a[Plan] --> b[Do]")).toBe(true);
    expect(kinds()).toEqual(["connector", "shape", "shape"]);
    const [line] = h.items().filter((item) => item.kind === "connector");
    expect(h.items().filter((item) => item.id === line?.from || item.id === line?.to)).toHaveLength(2);
    // Text that only starts like a diagram keeps every word.
    expect(itemsFromText("graph TD\nthis is not one").map((item) => item.kind)).toEqual(["note", "note"]);
    expect(itemsFromText("a --> b").map((item) => item.kind)).toEqual(["text"]);
    expect(diagramItems("graph TD")).toEqual({ problem: "the text holds no box" });
  });

  it("AC-3: the dialog draws while a person writes, and adds the result", () => {
    const pictures = { state: new Store({ loaded: 0, busy: 0, notice: "" }), media: { state: new Store({ adding: null }) } } as unknown as BoardPictures;
    const page = mount(createElement(ToolRail, { editor: h.editor, pictures }));
    page.click("tool-templates");
    page.click("diagram-open");
    expect([page.has("template-gallery"), page.has("A diagram with 5 boxes"), page.named("diagram-add")?.["disabled"]]).toEqual([false, true, false]);
    const write = (value: string) => (page.named("diagram-text")?.["onChange"] as (e: unknown) => void)({ target: { value } });
    for (const { onClick, children } of page.all((props, type) => type === "button" && props["aria-pressed"] !== undefined && typeof props.children === "string")) {
      (onClick as () => void)();
      expect([children, page.all((props) => typeof props["aria-label"] === "string" && /^A diagram with \d+ boxes/.test(props["aria-label"])).length]).toEqual([children, 1]);
    }
    expect(page.text()).toContain("PlantUML");
    write("a[Open");
    expect(page.text()).toContain("Not a diagram yet: line 1 is not a box or a link.");
    expect([page.has("A diagram with 5 boxes"), page.named("diagram-add")?.["disabled"]]).toEqual([false, true]);
    write("a[Open] --> b");
    page.click("diagram-add");
    expect([page.has("diagram-dialog"), kinds()]).toEqual([false, ["connector", "shape", "shape"]]);
    page.click("tool-templates");
    page.click("diagram-open");
    page.click("Close");
    expect(page.has("diagram-dialog")).toBe(false);
  });
});
