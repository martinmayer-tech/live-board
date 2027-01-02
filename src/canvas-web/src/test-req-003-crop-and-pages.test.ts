import { addItem, cropOf, listItems, type ElementOf } from "board-model";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { BoardPictures } from "./board-pictures.ts";
import { Store } from "./board-state.ts";
import { boxOfCrop, cropOfBox, moveInside, pullInside, ratioBox } from "./crop-box.ts";
import { createHarness } from "./editor-harness.ts";
import { mount } from "./hook-runtime.ts";
import { itemSvg } from "./item-svg.ts";
import { cornersOf, cropPatch, fillPart } from "./media-card.ts";
import { MAX_PAGES, pagesOf, rangeOf } from "./page-range.ts";
import type { PdfBook } from "./pdf-pages.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
let opened: PdfBook | "locked" | "broken" = "broken";
vi.mock("./pdf-pages.ts", () => ({ openPdf: () => Promise.resolve(opened) }));
const { CropDialog } = await import("./CropDialog.tsx");
const { PdfDialog } = await import("./PdfDialog.tsx");

const PICTURE = "p".repeat(43);
const size = { w: 400, h: 200 };
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("0000169 REQ-003: a part of a picture", () => {
  it("AC-2: a box moves and grows inside the picture only", () => {
    const box = { x: 100, y: 50, w: 100, h: 100 };
    expect([moveInside(box, -500, 20, size), moveInside(box, 900, 900, size)]).toEqual([{ ...box, x: 0, y: 70 }, { ...box, x: 300, y: 100 }]);
    expect(pullInside(box, "se", 30, 500, size, null)).toEqual({ x: 100, y: 50, w: 130, h: 150 });
    expect(pullInside(box, "nw", -500, -10, size, null)).toEqual({ x: 0, y: 40, w: 200, h: 110 });
    expect(pullInside(box, "e", -500, 0, size, null)).toEqual({ x: 100, y: 50, w: 4, h: 100 });
  });

  it("AC-2: a held shape stays, from each corner and each side", () => {
    const box = { x: 100, y: 50, w: 100, h: 50 };
    expect(pullInside(box, "se", 40, 0, size, 2)).toEqual({ x: 100, y: 50, w: 140, h: 70 });
    expect(pullInside(box, "nw", -40, 0, size, 2)).toEqual({ x: 60, y: 30, w: 140, h: 70 });
    expect(pullInside(box, "s", 0, 10, size, 2)).toEqual({ x: 100, y: 50, w: 120, h: 60 });
    expect(pullInside(box, "w", -900, 0, size, 2)).toEqual({ x: 0, y: 50, w: 200, h: 100 });
    expect(pullInside(box, "ne", 900, -900, size, 2)).toEqual({ x: 100, y: 0, w: 200, h: 100 });
    expect(pullInside(box, "e", -900, 0, size, 2)).toEqual({ x: 100, y: 50, w: 8, h: 4 });
    expect([ratioBox({ x: 300, y: 0, w: 100, h: 200 }, 1, size), ratioBox({ x: 0, y: 0, ...size }, 4, size)]).toEqual([{ x: 200, y: 0, w: 200, h: 200 }, { x: 0, y: 50, w: 400, h: 100 }]);
    expect(cropOfBox(boxOfCrop({ x: 0.5, y: 0.25, w: 0.5, h: 0.5 }, size), size)).toEqual({ x: 0.5, y: 0.25, w: 0.5, h: 0.5 });
  });

  const picture = (more = {}) => {
    const doc = new Y.Doc();
    addItem(doc, { kind: "image", picture: PICTURE, x: 10, y: 20, ...size, ...more });
    return listItems(doc)[0] as ElementOf<"image">;
  };

  it("AC-2: the part that stays keeps its place and its size, and the whole comes back", () => {
    const item = picture();
    const cut = { ...item, crop: "5000,2500,2500,5000", ...cropPatch(item, { x: 0.5, y: 0.25, w: 0.25, h: 0.5 }) };
    expect(cut).toMatchObject({ x: 210, y: 70, w: 100, h: 100 });
    expect(cropPatch(cut, { x: 0, y: 0, w: 1, h: 1 })).toEqual({ x: 10, y: 20, ...size });
  });

  it("AC-3: an SVG file holds the part and the corners", () => {
    const address = () => "data:image/png;base64,AA";
    expect(itemSvg(picture(), () => 0, address).map(({ tag }) => tag)).toEqual(["image"]);
    const [clip, drawn] = itemSvg(picture({ crop: "5000,0,5000,5000", corners: "circle" }), () => 0, address);
    expect(clip).toMatchObject({ tag: "clipPath", children: [{ attrs: { rx: 200, ry: 100 } }] });
    expect(drawn).toMatchObject({ tag: "g", children: [{ tag: "svg", attrs: { viewBox: "0.5 0 0.5 0.5" } }] });
    expect(drawn?.attrs["clipPath"]).toBe(`url(#${String(clip?.attrs["id"])})`);
    expect([cornersOf(picture()), cornersOf(picture({ corners: "round" }))]).toEqual([undefined, { rx: 24, ry: 24 }]);
    expect([fillPart({ w: 200, h: 100 }, { w: 50, h: 50 }), fillPart({ w: 100, h: 200 }, { w: 50, h: 50 })]).toEqual([{ x: 0.25, y: 0, w: 0.5, h: 1 }, { x: 0, y: 0.25, w: 1, h: 0.5 }]);
  });

  it("AC-2: the window crops with the keys and the numbers, as one step", () => {
    const h = createHarness();
    const id = addItem(h.doc, { kind: "image", picture: PICTURE, x: 0, y: 0, ...size });
    h.editor.select([id]);
    const pictures = { state: new Store({ loaded: 1 }), bitmapOf: () => ({ width: 800, height: 400 }), addressOf: () => "blob:1" } as unknown as BoardPictures;
    const page = mount(createElement(CropDialog, { editor: h.editor, pictures }));
    expect(page.has("crop-dialog")).toBe(false);
    h.editor.openText(id);
    const key = (name: string, shiftKey = false) => (page.named("crop-part")?.["onKeyDown"] as (e: unknown) => void)({ key: name, shiftKey, preventDefault: () => {} });
    const write = (side: string, valueAsNumber: number) => (page.named(`crop-number-${side}`)?.["onChange"] as (e: unknown) => void)({ target: { valueAsNumber } });
    write("w", 50);
    write("h", 40);
    write("x", 10);
    write("y", 20);
    write("y", NaN);
    key("ArrowRight");
    key("ArrowDown", true);
    key("a");
    page.click("corners-round");
    page.click("crop-done");
    const item = h.item(id) as ElementOf<"image">;
    expect(cropOf(item.crop)).toEqual({ x: 0.11, y: 0.2, w: 0.5, h: 0.41 });
    expect(item).toMatchObject({ x: 44, y: 40, w: 200, h: 82, corners: "round" });
    expect([page.has("crop-dialog"), h.editor.state.get().dialog]).toEqual([false, null]);
    h.editor.showDialog("crop");
    page.click("corners-circle");
    expect(page.named("ratio-1:1")?.["aria-pressed"]).toBe(true);
    page.click("crop-whole");
    page.click("crop-done");
    expect(h.item(id)).toMatchObject({ x: 0, y: 0, ...size, crop: "", corners: "square" });
    h.editor.undo();
    h.editor.undo();
    expect(h.item(id)).toMatchObject({ ...size, crop: "" });
  });
});

describe("0000169 REQ-003: the pages of a PDF file", () => {
  it.each([["1-3, 7", [1, 2, 3, 7]], ["7,1 2", [1, 2, 7]], ["8-", [8, 9, 10]], ["-2", [1, 2]], ["9 - 30", [9, 10]], ["2-2;2", [2]]])("AC-1: reads %s", (text, pages) => {
    expect(pagesOf(text, 10)).toEqual(pages);
  });
  it.each(["", " ", "0", "11", "4-2", "a", "1-b", "-"])("AC-1: takes no pages from %j", (text) => {
    expect(pagesOf(text, 10)).toBeUndefined();
  });
  it("AC-1: writes the shortest range", () => {
    expect([rangeOf([3, 1, 2, 7]), rangeOf([]), rangeOf([5])]).toEqual(["1-3, 7", "", "5"]);
  });

  const book = (pages: number): PdfBook => ({ pages, draw: vi.fn(() => Promise.resolve(new Blob(["x"]))), close: vi.fn() });
  const open = (add: () => Promise<{ id: string; w: number; h: number } | undefined>) => {
    const h = createHarness();
    const state = new Store({ notice: "The board is full." });
    const tell = vi.fn();
    const page = mount(createElement(PdfDialog, { editor: h.editor, pictures: { add, tell, state } as unknown as BoardPictures }));
    h.editor.showPdf(new File(["x"], "plan.pdf"));
    return { h, page, tell, status: () => page.text() };
  };

  it("AC-1: adds the chosen pages in rows, each with its name", async () => {
    opened = book(3);
    const { h, page } = open(() => Promise.resolve({ id: PICTURE, w: 600, h: 800 }));
    page.text();
    await settle();
    expect(page.text()).toContain("3 of 3 pages");
    page.click("Page 2");
    expect(page.named("pdf-range")?.["value"]).toBe("1, 3");
    page.click("pdf-add");
    await settle();
    expect(h.items()).toMatchObject([{ kind: "image", alt: "plan.pdf, page 1", w: 480, h: 640 }, { alt: "plan.pdf, page 3" }]);
    expect((h.items()[1]?.x as number) - (h.items()[0]?.x as number)).toBe(520);
    expect(page.has("pdf-dialog")).toBe(false);
    h.editor.undo();
    expect(h.items()).toEqual([]);
  });

  it("AC-1: takes fifty pages at most, and tells when the board is full", async () => {
    opened = book(60);
    let room = 2;
    const { h, page, tell } = open(() => Promise.resolve(room-- > 0 ? { id: PICTURE, w: 600, h: 800 } : undefined));
    page.text();
    await settle();
    expect(page.named("pdf-range")?.["value"]).toBe(`1-${MAX_PAGES}`);
    const write = (value: string) => (page.named("pdf-range")?.["onChange"] as (e: unknown) => void)({ target: { value } });
    write("1-60");
    expect([page.text().includes("Choose 50 pages at most"), page.named("pdf-add")?.["disabled"]]).toEqual([true, true]);
    write("x");
    expect(page.text()).toContain("Write pages from 1 to 60");
    write("1-3");
    page.click("pdf-add");
    await settle();
    expect([h.items().length, tell.mock.calls]).toEqual([2, [["2 of 3 pages are on the board. The board is full."]]]);
  });

  it("AC-1: says why a file doesn't open", async () => {
    opened = "locked";
    const { page } = open(() => Promise.resolve(undefined));
    page.text();
    await settle();
    expect(page.text()).toContain("needs a password");
  });
});
