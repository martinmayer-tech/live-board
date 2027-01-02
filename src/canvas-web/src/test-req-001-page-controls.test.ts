import { addItem, itemsFromJson, type BoardItem, type NewItem } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardPictures } from "./board-pictures.ts";
import { Store } from "./board-state.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));

const saved: { name: string; blob: Blob }[] = [];
vi.mock("./board-export.ts", async (original) => ({ ...(await original<object>()), saveFile: (blob: Blob, name: string) => void saved.push({ blob, name }) }));
vi.mock("./item-text.ts", async (original) => ({ ...(await original<object>()), measureText: (text: string) => text.length * 8 }));
vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 800 });
const { StyleBar } = await import("./StyleBar.tsx");
const { ShareMenu } = await import("./ShareMenu.tsx");
const { ViewBar } = await import("./ViewBar.tsx");
const { ToolRail } = await import("./ToolRail.tsx");

let h: Harness;
beforeEach(() => {
  h = createHarness();
  saved.length = 0;
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const add = (item: Partial<NewItem> & { kind: BoardItem["kind"] }) => addItem(h.doc, { x: 0, y: 0, w: 100, h: 100, ...item } as NewItem);

function fakePictures() {
  const state = new Store({ loaded: 0, busy: 0, notice: "" });
  const add = vi.fn(() => Promise.resolve({ id: "p".repeat(43), w: 10, h: 10 }));
  const pictures = { state, media: { state: new Store({ adding: null }) }, add, blobOf: () => Promise.resolve(undefined), addressOf: () => undefined, bitmapOf: () => undefined, dismiss: vi.fn(() => state.set({ notice: "" })) };
  return { state, add, pictures: pictures as unknown as BoardPictures };
}

describe("req-001-page-controls: the bar of the selected items", () => {
  const bar = () => mount(createElement(StyleBar, { editor: h.editor }));
  const pick = (...ids: string[]) => h.editor.select(ids);

  it("shows nothing without a selection, and only what every item has", () => {
    const [note, line] = [add({ kind: "note" }), add({ kind: "connector", fromX: 0, fromY: 0, toX: 50, toY: 50 } as never)];
    const page = bar();
    expect(page.has("style-bar")).toBe(false);
    pick(note);
    expect(["style-colour", "style-ends", "style-alt", "style-arrange", "Delete note"].map(page.has)).toEqual([true, false, false, true, true]);
    pick(line);
    expect(["style-colour", "style-ends", "style-line"].map(page.has)).toEqual([false, true, true]);
    pick(note, line);
    expect(["style-colour", "style-ends", "Delete 2 items"].map(page.has)).toEqual([false, false, true]);
  });

  it("changes the look of a shape", () => {
    const id = add({ kind: "shape", text: "Hi" });
    pick(id);
    const page = bar();
    page.click("style-colour");
    page.click("Strong blue");
    expect(h.item(id)).toMatchObject({ fill: "#2f5bd3", textColour: "#ffffff" });
    page.click("style-line");
    page.click("Strong red");
    (page.saying("button", "8 px")?.["onClick"] as () => void)();
    (page.saying("button", "Dashed")?.["onClick"] as () => void)();
    page.click("style-letters");
    page.click("Large");
    page.click("Black");
    page.click("style-shape");
    page.click("Star");
    page.click("Bold");
    page.click("Text right");
    expect(h.item(id)).toMatchObject({ stroke: "#d62828", strokeWidth: 8, dashed: true, fontSize: 24, textColour: "#1f2328", shape: "star", bold: true, align: "right" });
    page.click("style-shape");
    expect(page.has("panel-shape")).toBe(false);
  });

  it("changes the route and the ends of a connector, and the colour of a note", () => {
    const [line, note] = [add({ kind: "connector", fromX: 0, fromY: 0, toX: 50, toY: 50 } as never), add({ kind: "note" })];
    const page = bar();
    pick(line);
    page.click("style-ends");
    page.click("route-curved");
    page.click("startHead-circle");
    page.click("endHead-many");
    expect(h.item(line)).toMatchObject({ route: "curved", startHead: "circle", endHead: "many" });
    pick(note);
    page.click("style-colour");
    page.click("Pink");
    expect(h.item(note)).toMatchObject({ colour: "#ffb8c6" });
  });

  it("arranges, groups, and connects several items", () => {
    const ids = [add({ kind: "note", x: 0, y: 0 }), add({ kind: "note", x: 220, y: 40 }), add({ kind: "note", x: 700, y: 90 })];
    pick(...ids);
    const page = bar();
    page.click("style-arrange");
    page.click("align-top");
    expect(ids.map((id) => h.item(id).y)).toEqual([0, 0, 0]);
    page.click("Space evenly across");
    expect(ids.map((id) => h.item(id).x)).toEqual([0, 350, 700]);
    page.click("connect");
    expect(h.items().filter((item) => item.kind === "connector")).toHaveLength(2);
    page.click("group");
    expect(new Set(ids.map((id) => h.item(id).group)).size).toBe(1);
    page.click("Ungroup (Ctrl+Shift+G)");
    expect(h.item(ids[0]!).group).toBe("");
    for (const [name, field, value] of [["align-left", "x", 0], ["Align middles", "y", 0]] as const) {
      page.click(name);
      expect(ids.map((id) => h.item(id)[field])).toEqual([value, value, value]);
    }
    page.click("tidy");
    expect(new Set(ids.map((id) => `${h.item(id).x},${h.item(id).y}`)).size).toBe(3);
    pick(ids[0]!);
    page.click("style-arrange");
    page.click("Bring to front");
    expect(h.items().at(-1)?.id).toBe(ids[0]);
    page.click("Send to back");
    expect(h.items()[0]?.id).toBe(ids[0]);
  });

  it("0000154 REQ-002 and REQ-003: offers layouts for joined boxes, and orders that the notes have", () => {
    const [a, b] = [add({ kind: "shape", y: 900 }), add({ kind: "shape", x: 5, y: 900 })] as [string, string];
    const page = bar();
    pick(a, b);
    page.click("style-arrange");
    expect([page.has("lay-down"), page.has("sort-notes")]).toEqual([false, false]);
    page.click("connect");
    for (const [name, field] of [["lay-right", "x"], ["lay-down", "y"], ["lay-map", "x"]] as const) {
      page.click(name);
      expect(Math.abs(h.item(a)[field] - h.item(b)[field])).toBeGreaterThan(80);
    }
    const notes = [add({ kind: "note", tags: "one" }), add({ kind: "note", x: 9, author: "Ada" })] as [string, string];
    h.editor.votes = new Map([[notes[1], 2]]);
    pick(...notes);
    if (!page.has("sort-notes")) page.click("style-arrange");
    for (const name of ["Colour", "Tag", "Writer", "Votes"]) {
      (page.saying("button", name)?.["onClick"] as () => void)();
      expect(h.item(notes[0]).x === h.item(notes[1]).x).toBe(name === "Colour");
    }
  });

  it("links an object to a frame, and describes a picture", () => {
    const [frame, shape, image] = [add({ kind: "frame", x: 500 }), add({ kind: "shape" }), add({ kind: "image", picture: "p".repeat(43) })];
    const page = bar();
    pick(shape);
    page.click("style-link");
    page.click("link-frame");
    expect(h.item(shape)).toMatchObject({ link: frame });
    (page.saying("button", "No link")?.["onClick"] as () => void)();
    expect(h.item(shape)).toMatchObject({ link: "" });
    pick(image);
    page.click("style-alt");
    (page.named("alt-text")?.["onBlur"] as (e: unknown) => void)({ target: { value: " A red door " } });
    expect(h.item(image)).toMatchObject({ alt: "A red door" });
    expect(page.has("Delete picture")).toBe(true);
  });

  it("says that a link needs a frame first", () => {
    pick(add({ kind: "shape" }));
    const page = bar();
    page.click("style-link");
    expect(page.text()).toContain("Add a frame first");
  });

  it("a locked item offers its unlock and a copy alone, and a delete takes the rest", () => {
    const id = add({ kind: "note" });
    pick(id);
    const page = bar();
    page.click("lock");
    expect([h.item(id).locked, page.has("Unlock"), page.has("style-colour"), page.has("note-delete")]).toEqual([true, true, false, false]);
    page.click("lock");
    page.click("duplicate");
    expect(h.items()).toHaveLength(2);
    page.click("note-delete");
    expect(h.items().map((item) => item.id)).toEqual([id]);
  });

  it("goes below an item at the top, and its panels open upwards in the lower half", () => {
    const place = (y: number) => {
      pick(add({ kind: "note", y }));
      const { className, style } = bar().named("style-bar") as { className: string; style: { left: number; top: number } };
      return [className.includes("up"), style.top, style.left];
    };
    expect(place(0)).toEqual([false, 134, 260]);
    expect(place(600)).toEqual([true, 518, 260]);
  });
});

const onCopy = vi.fn<(file: string) => void>();

describe("req-001-page-controls: files and views", () => {
  const share = (snapshot: () => Promise<Blob | null> = () => Promise.resolve(new Blob(["png"]))) =>
    mount(createElement(ShareMenu, { editor: h.editor, pictures: fakePictures().pictures, snapshot, name: "board-x", onCopy }));

  it("saves the board or the selection in each format", async () => {
    const id = add({ kind: "note", text: "kept" });
    add({ kind: "note", x: 500, text: "left out" });
    const page = share();
    page.click("share");
    expect(page.text()).toContain("Save the board as");
    for (const kind of ["png", "svg", "json"]) {
      if (!page.has("share-menu")) page.click("share");
      page.click(`save-${kind}`);
      await vi.waitFor(() => expect(page.has("share-menu")).toBe(false));
    }
    expect(saved.map(({ name }) => name)).toEqual(["board-x.png", "board-x.svg", "board-x.json"]);
    expect(await saved[1]?.blob.text()).toContain("left out");
    h.editor.select([id]);
    page.click("share");
    expect(page.text()).toContain("Save the selection as");
    page.click("save-json");
    await vi.waitFor(() => expect(saved).toHaveLength(4));
    const file = await saved[3]?.blob.text();
    expect([file?.includes("kept"), file?.includes("left out")]).toEqual([true, false]);
  });

  it("0000143 REQ-002 AC-1: copies the whole board, whatever the selection, and a viewer may too", async () => {
    const id = add({ kind: "note", text: "first" });
    add({ kind: "note", text: "second" });
    h.editor.select([id]);
    h.editor.setReadOnly(true);
    const page = share();
    page.click("share");
    page.click("copy-board");
    await vi.waitFor(() => expect(onCopy).toHaveBeenCalledTimes(1));
    expect(itemsFromJson(onCopy.mock.calls[0]?.[0] ?? "")?.map((item) => "text" in item && item.text)).toEqual(["first", "second"]);
    h.editor.setReadOnly(false);
  });

  it("offers no file of an empty board, and says when the browser draws none", async () => {
    const page = share(() => Promise.resolve(null));
    page.click("share");
    expect(page.named("save-png")?.["disabled"]).toBe(true);
    add({ kind: "note" });
    page.click("save-png");
    await vi.waitFor(() => expect(page.text()).toContain("couldn't draw this file"));
    expect(saved).toEqual([]);
  });

  it("adds a board file, and refuses any other", async () => {
    add({ kind: "note", text: "from a file" });
    const page = share();
    page.click("share");
    page.click("save-json");
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    const read = (text: string) => (page.named("board-file")?.["onChange"] as (e: unknown) => void)({ target: { files: [{ text: () => Promise.resolve(text) }], value: "x" } });
    read((await saved[0]?.blob.text()) ?? "");
    await vi.waitFor(() => expect(h.items().map((item) => "text" in item && item.text)).toEqual(["from a file", "from a file"]));
    page.click("share");
    read("no board");
    await vi.waitFor(() => expect(page.text()).toContain("This file holds no board."));
  });

  it("undoes, zooms, and plays the frames", () => {
    const [first, second] = [add({ kind: "frame", x: 0, text: "Start" } as never), add({ kind: "frame", x: 400, text: "End" } as never)];
    const button = add({ kind: "shape", x: 10, y: 10, w: 20, h: 20, link: second } as never);
    const page = mount(createElement(ViewBar, { editor: h.editor, pictures: fakePictures().pictures, snapshot: () => Promise.resolve(null), name: "x", onCopy }));
    h.editor.select([button]);
    h.editor.nudge(5, 0);
    page.click("undo");
    expect(h.item(button).x).toBe(10);
    page.click("redo");
    expect(h.item(button).x).toBe(15);
    page.click("Zoom in");
    expect(h.camera().zoom).toBeGreaterThan(1);
    page.click("zoom-level");
    expect(h.camera().zoom).toBe(1);
    page.click("Zoom out");
    expect(h.camera().zoom).toBeLessThan(1);
    page.click("zoom-fit");

    page.click("play");
    const place = () => (page.named("player-place")?.["children"] as string | undefined) ?? "";
    expect(place()).toContain("(1 of 2)");
    page.click("hotspot");
    expect(place()).toContain("(2 of 2)");
    page.click("player-back");
    expect(place()).toContain("(1 of 2)");
    const press = (key: string) => (page.named("player")?.["onKeyDown"] as (e: unknown) => void)({ key, preventDefault: () => {} });
    press("ArrowRight");
    press("ArrowRight");
    press("x");
    expect(place()).toContain("(2 of 2)");
    page.click("player-previous");
    expect(place()).toContain("(1 of 2)");
    page.click("player-screen");
    expect(page.named("hotspot")?.["className"]).toBe("hotspot hinted");
    (page.named("hotspot")?.["onKeyDown"] as (e: unknown) => void)({ key: "Enter", preventDefault: () => {} });
    expect(place()).toContain("(2 of 2)");
    h.editor.select([first, second]);
    h.editor.deleteSelected();
    expect(page.text()).toContain("No frame is left on this board.");
    page.click("player-close");
    expect(page.has("player")).toBe(false);
  });
});

describe("req-001-page-controls: the tools", () => {
  const rail = (pictures = fakePictures().pictures) => mount(createElement(ToolRail, { editor: h.editor, pictures }));
  const tool = () => h.editor.state.get().tool;

  it("each button picks its tool", () => {
    const page = rail();
    for (const name of ["hand", "note", "text", "connector", "frame", "comment", "pen", "select"]) {
      page.click(`tool-${name}`);
      expect([tool().name, page.named(`tool-${name}`)?.["aria-pressed"]]).toEqual([name, true]);
    }
  });

  it("the panels hold shapes, stamps, parts, and ink", () => {
    const page = rail();
    page.click("tool-shapes");
    page.click("shape-star");
    expect(tool()).toEqual({ name: "shape", shape: "star" });
    page.click("tool-stamps");
    page.click("stamp-heart");
    expect(tool()).toEqual({ name: "stamp", stamp: "❤️" });
    page.click("tool-parts");
    page.click("part-button");
    expect(tool()).toEqual({ name: "part", part: "button" });
    page.click("tool-pen");
    page.click("ink-highlighter");
    page.click("32 px");
    page.click("Green");
    expect(h.editor.state.get().ink.highlighter).toEqual({ stroke: "#70e000", strokeWidth: 32 });
    page.click("ink-eraser");
    expect(page.has("Line width")).toBe(false);
    page.click("tool-shapes");
    expect([tool().name, page.has("shape-star")]).toEqual(["select", true]);
    page.click("tool-shapes");
    expect(page.has("shape-star")).toBe(false);
  });

  it("the gallery finds a template and puts it on the board", () => {
    const page = rail();
    page.click("tool-templates");
    const search = (value: string) => (page.named("Search templates")?.["onChange"] as (e: unknown) => void)({ target: { value } });
    search("no such template");
    expect(page.text()).toContain("No template matches");
    search("kanban");
    expect([page.has("template-kanban"), page.has("template-swot")]).toEqual([true, false]);
    page.click("template-kanban");
    expect(page.has("template-gallery")).toBe(false);
    expect(h.items().length).toBeGreaterThan(4);
  });

  it("a picture file goes on the board, and a failure shows until the person closes it", async () => {
    const { pictures, state, add: upload } = fakePictures();
    const page = rail(pictures);
    const files = [new File(["x"], "a.png", { type: "image/png" })];
    (page.named("picture-file")?.["onChange"] as (e: unknown) => void)({ target: { files, value: "a" } });
    await settle();
    expect(upload).toHaveBeenCalledWith(files[0]);
    expect(h.items().map((item) => item.kind)).toEqual(["image"]);
    state.set({ busy: 1 });
    expect(page.named("picture-notice")?.["role"]).toBe("status");
    state.set({ busy: 0, notice: "No room" });
    expect(page.named("picture-notice")?.["role"]).toBe("alert");
    (page.all((props) => props["aria-label"] === "Close")[0]?.["onClick"] as () => void)();
    expect(page.has("picture-notice")).toBe(false);
  });
});
