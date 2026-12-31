import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; x: number; y: number; w: number; h: number; shape?: string; fill?: string; text: string };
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

async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
  await page.mouse.move(...to);
  await page.mouse.up();
}

async function drawShape(page: Page, shape: string, from: [number, number], to: [number, number]): Promise<void> {
  await page.getByTestId("tool-shapes").click();
  await page.getByTestId(`shape-${shape}`).click();
  await drag(page, from, to);
  await expect(page.getByTestId("note-editor")).toBeVisible();
  await page.keyboard.press("Escape");
}

test.describe("req-002-drawing-toolkit: people draw and arrange more than notes", () => {
  test("AC-1: a shape with text and colour shows in the other browser", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.getByTestId("tool-shapes").click();
    await a.getByTestId("shape-diamond").click();
    await drag(a, [300, 200], [500, 320]);
    await a.getByTestId("note-editor").fill("Ready?");
    await a.keyboard.press("Enter");
    await a.getByTestId("style-colour").click();
    await a.getByTestId("panel-colour").getByRole("button").nth(3).click();

    await expect.poll(() => items(b)).toMatchObject([{ kind: "shape", shape: "diamond", x: 300, y: 200, w: 200, h: 120, text: "Ready?" }]);
    await expect.poll(async () => (await items(b))[0]!.fill).toBe((await items(a))[0]!.fill);
    expect((await items(a))[0]!.fill).toMatch(/^#/);
  });

  test("AC-2: several items line up from the bar, and undo puts them back", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await drawShape(page, "rect", [300, 150], [400, 210]);
    await drawShape(page, "ellipse", [517, 331], [617, 391]);
    await page.keyboard.press("Control+a");
    await page.getByTestId("style-arrange").click();
    await page.getByRole("button", { name: "Align left" }).click();
    expect((await items(page)).map(({ x }) => x)).toEqual([300, 300]);
    await page.getByTestId("undo").click();
    expect((await items(page)).map(({ x }) => x)).toEqual([300, 517]);
    await page.getByTestId("redo").click();
    expect((await items(page)).map(({ x }) => x)).toEqual([300, 300]);
  });

  test("AC-3: undo leaves the other person's work alone", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await drawShape(a, "rect", [300, 150], [400, 210]);
    await expect.poll(async () => (await items(b)).length).toBe(1);
    await drawShape(b, "star", [517, 331], [617, 431]);
    await expect.poll(async () => (await items(a)).length).toBe(2);
    await a.keyboard.press("Control+z");
    await expect.poll(async () => (await items(b)).map(({ shape }) => shape)).toEqual(["star"]);
  });

  test("AC-4: a corner handle resizes the selection", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await drawShape(page, "rect", [300, 150], [400, 210]);
    await drag(page, [400, 210], [460, 250]);
    expect(await items(page)).toMatchObject([{ x: 300, y: 150, w: 160, h: 100 }]);
  });

  test("AC-6: the wheel zooms with the pointer over a bar", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.getByTestId("tool-note").hover();
    await page.mouse.wheel(0, 300);
    await expect(page.getByTestId("zoom-level")).not.toHaveText("100%");
  });

  test("AC-5: a panel stays inside a short window", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.setViewportSize({ width: 1000, height: 600 });
    await drawShape(page, "rect", [300, 420], [400, 520]);
    for (const panel of ["colour", "arrange"]) {
      await page.getByTestId(`style-${panel}`).click();
      const box = (await page.getByTestId(`panel-${panel}`).boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(600);
    }
  });
});
