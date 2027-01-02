import { isEmoji, isIconPath, listItems } from "board-model";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { describeSelection } from "./describe-items.ts";
import { createHarness } from "./editor-harness.ts";
import { findItems } from "./find-items.ts";
import { mount } from "./hook-runtime.ts";
import { itemSvg } from "./item-svg.ts";
import { emojiChoices, findChoices, iconPath, type Choice } from "./picker-data.ts";
import { loadEmoji, loadIcons } from "./picker-lists.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { START_ICONS, StampPanel } = await import("./StampPanel.tsx");

describe("REQ-003: icons and emoji (ADR-0144)", () => {
  it("turns each shape of an icon file into a path", () => {
    expect(iconPath([["path", { d: "m13 2-3 5h4" }], ["path", { d: "M1 2L3 4" }]])).toBe("M13 2l-3 5h4M1 2L3 4");
    expect(iconPath([["path", { d: "m5 6h1" }]])).toBe("M5 6h1");
    expect(iconPath([["line", { x1: "1", y1: 2, x2: 3, y2: 4 }], ["circle", { cx: 12, cy: 12, r: 2 }]])).toBe("M1 2L3 4M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z");
    expect(iconPath([["polyline", { points: "1,2 3,4" }], ["polygon", { points: "1 2 3 4 5 6" }]])).toBe("M1 2 3 4M1 2 3 4 5 6z");
    expect(iconPath([["rect", { x: 1, y: 2, width: 3, height: 4 }]])).toBe("M1 2h3v4h-3z");
    expect(iconPath([["rect", { x: 1, y: 2, width: 6, height: 8, rx: 1 }]])).toBe("M2 2h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1z");
    expect(() => iconPath([["text", {}]])).toThrow("no path for text");
  });

  it("the board takes every icon and emoji of the lists", async () => {
    const [icons, emoji] = await Promise.all([loadIcons(), loadEmoji()]);
    expect([icons.length > 1500, emoji.length > 1500]).toEqual([true, true]);
    expect(icons.filter(([, , path]) => !isIconPath(path))).toEqual([]);
    expect(emoji.filter(([, , value]) => !isEmoji(value))).toEqual([]);
    const names = new Set(icons.map(([name]) => name));
    expect(START_ICONS.filter((name) => !names.has(name))).toEqual([]);
  });

  it("finds every word of a search, and puts names first", () => {
    const list: Choice[] = [["bulb", "idea light", "1"], ["light idea", "", "2"], ["sun", "day", "3"]];
    const found = (search: string, most = 9) => findChoices(list, search, most).map(([, , value]) => value);
    expect([found("idea"), found("LIG id"), found("zzz"), found("  "), found("", 2)]).toEqual([["2", "1"], ["2", "1"], [], ["1", "2", "3"], ["1", "2"]]);
    expect(emojiChoices({ "🎉": { name: "party popper" } }, { "🎉": ["party popper", "tada", "big_day"] })).toEqual([["party popper", "tada big day", "🎉"]]);
  });

  it("the panel searches both lists, and gives the board a tool", async () => {
    const onPick = vi.fn();
    const page = mount(createElement(StampPanel, { onPick, chosen: { name: "select" } }));
    expect(page.has("icon-choices")).toBe(false);
    await vi.waitFor(() => expect(page.has("icon-choices")).toBe(true));
    const search = (value: string) => (page.all((props) => props["data-testid"] === "choice-search")[0]?.["onChange"] as (e: object) => void)({ target: { value } });
    expect(page.all((props) => props["aria-label"] === "map pin")).toHaveLength(1);
    search("taco");
    page.click("taco");
    search("rocket");
    page.click("rocket");
    expect(onPick.mock.calls.map(([tool]) => tool as object)).toMatchObject([{ name: "stamp", stamp: "🌮" }, { name: "icon", icon: { name: "rocket" } }]);
    search("qqqq");
    expect([page.has("icon-choices"), page.has("emoji-choices"), page.has("Stamps")]).toEqual([false, false, true]);
  });

  it("an icon lands where the press was, says its name, and keeps its colour for the next one", () => {
    const h = createHarness();
    const tool = { name: "icon", icon: { name: "flag", path: "M0 0h24" } } as const;
    h.editor.setTool(tool);
    h.drag([[300, 200]]);
    expect(h.items()).toMatchObject([{ kind: "icon", name: "flag", x: 268, y: 168, w: 64, h: 64 }]);
    expect([h.selected().length, h.editor.state.get().tool.name]).toEqual([1, "select"]);
    h.editor.style({ stroke: "#2f5bd3" });
    h.editor.setTool(tool);
    h.key("Enter");
    const [, next] = h.items();
    expect(next).toMatchObject({ stroke: "#2f5bd3", x: 368, y: 268 });
    expect(describeSelection([next!], h.items())).toBe("Icon: flag");
    expect(findItems(h.items(), "FLAG")).toHaveLength(2);
    expect(itemSvg(next!, () => 0)).toMatchObject([{ tag: "path", attrs: { d: "M0 0h24", stroke: "#2f5bd3" }, children: [{ tag: "title", text: "flag" }] }]);
    h.editor.setTool({ name: "stamp", stamp: "no" });
    h.drag([[300, 200]]);
    expect(listItems(h.doc)).toHaveLength(2);
  });
});
