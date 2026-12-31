import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; text: string; x: number; y: number; from?: string; to?: string; startX?: number; startY?: number; route?: string };
type Hook = { __board: { listItems: () => Item[] } };

async function openBoard(browser: Browser, id: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  return page;
}

const boardId = () => `e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
const items = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems());
const lines = async (page: Page) => (await items(page)).filter(({ kind }) => kind === "connector");

async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
  await page.mouse.move(...to);
  await page.mouse.up();
}

/** Draws a rectangle with a word in it. */
async function drawBox(page: Page, from: [number, number], to: [number, number], text: string): Promise<void> {
  await page.getByTestId("tool-shapes").click();
  await page.getByTestId("shape-rect").click();
  await drag(page, from, to);
  await page.getByTestId("note-editor").fill(text);
  await page.keyboard.press("Enter");
}

test.describe("req-001-connected-diagrams: lines join objects and follow them", () => {
  test("AC-1: a line drawn with the tool follows its object in the other browser", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await drawBox(a, [300, 200], [420, 280], "one");
    await drawBox(a, [620, 200], [740, 280], "two");
    await a.keyboard.press("l");
    await drag(a, [360, 240], [680, 240]);
    await expect.poll(() => lines(b)).toMatchObject([{ startX: 420, startY: 240 }]);

    await b.keyboard.down("Control");
    await drag(b, [360, 230], [360, 430]);
    await b.keyboard.up("Control");
    await expect.poll(() => lines(a)).toMatchObject([{ startX: 420, startY: 440 }]);
  });

  test("AC-2: a click on a dot grows the diagram, and typing names the copy", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await drawBox(page, [300, 200], [420, 280], "one");
    await page.getByTestId("link-right").click();
    await page.keyboard.type("two");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Control+ArrowDown");
    await page.keyboard.type("three");
    await page.keyboard.press("Enter");
    const all = await items(page);
    expect(all.filter(({ kind }) => kind === "shape").map(({ text, x, y }) => [text, x, y])).toEqual([["one", 300, 200], ["two", 500, 200], ["three", 500, 360]]);
    expect((await lines(page)).every(({ from, to }) => from && to)).toBe(true);
  });

  test("AC-3: a line takes a label and a route, and its end moves off the object", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await drawBox(page, [300, 200], [420, 280], "one");
    await drawBox(page, [620, 200], [740, 280], "two");
    await page.keyboard.press("l");
    await drag(page, [360, 240], [680, 240]);
    await page.getByTestId("style-ends").click();
    await page.getByTestId("route-straight").click();
    await page.keyboard.press("Enter");
    await page.getByTestId("note-editor").fill("yes");
    await page.keyboard.press("Enter");
    expect(await lines(page)).toMatchObject([{ text: "yes", route: "straight" }]);
    await drag(page, [620, 240], [600, 500]);
    expect(await lines(page)).toMatchObject([{ to: "" }]);
  });
});
