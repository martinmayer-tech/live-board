import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Hook = { __board: { camera: () => { x: number; y: number; zoom: number } } };

const boardId = () => `e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
const camera = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.camera());

async function openBoard(browser: Browser, id: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  await expect(page.getByTestId("find")).toBeVisible();
  return page;
}

async function writeNote(page: Page, x: number, y: number, text: string): Promise<void> {
  await page.mouse.dblclick(x, y);
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
}

test.describe("req-001-see-and-find: a person finds things and people", () => {
  test("REQ-001: words lead to their note from anywhere on the board", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await writeNote(page, 300, 250, "Budget for May");
    await page.mouse.move(600, 400);
    await page.mouse.wheel(4000, 3000);
    await expect.poll(async () => (await camera(page)).x).toBeGreaterThan(500);
    await page.getByTestId("board-canvas").focus();
    await page.keyboard.press("Control+f");
    await expect(page.getByTestId("find-words")).toBeFocused();
    await page.keyboard.type("budget");
    await expect(page.getByTestId("find-count")).toHaveText("1 found");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("find-count")).toHaveText("1 of 1");
    await expect(page.getByTestId("selection-status")).toHaveText("Sticky note: Budget for May");
    await expect(page.getByTestId("style-bar")).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("find-bar")).toBeHidden();
    await expect(page.getByTestId("board-canvas")).toBeFocused();
  });

  test("REQ-002: a press on the small map goes there, and the map comes back after a reload", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await writeNote(page, 300, 250, "Here");
    await page.getByTestId("map").click();
    const map = page.getByTestId("small-map");
    await expect(map).toBeVisible();
    const start = await camera(page);
    await map.click({ position: { x: 5, y: 5 } });
    await expect.poll(async () => (await camera(page)).x).toBeLessThan(start.x - 100);
    await page.reload();
    await expect(map).toBeVisible({ timeout: 15_000 });
  });

  test("REQ-003 and REQ-004: others see the selection, the words, and the reactions of a person", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await writeNote(a, 300, 250, "Ours");
    await a.keyboard.press("Enter");
    const area = b.getByTestId("remote-area");
    await expect(area).toHaveText("Anonymous");
    await a.getByTestId("talk").click();
    await expect(a.getByTestId("talk-words")).toBeFocused();
    await a.keyboard.type("Look at this one");
    await a.keyboard.press("Enter");
    await expect(b.getByTestId("remote-cursor").getByText("Look at this one")).toBeVisible();
    await a.getByTestId("talk-bar").getByRole("button", { name: "Party" }).click();
    await expect(b.getByTestId("reaction")).toHaveText("🎉");
    await expect(a.getByTestId("reaction")).toHaveText("🎉");
    if (process.env.SHOTS) {
      await b.getByTestId("map").click();
      await b.getByTestId("find").click();
      await b.keyboard.type("ours");
      await b.screenshot({ path: `${process.env.SHOTS}/others.png` });
      await a.screenshot({ path: `${process.env.SHOTS}/self.png` });
      await b.setViewportSize({ width: 390, height: 760 });
      await b.getByTestId("talk").click();
      await b.screenshot({ path: `${process.env.SHOTS}/phone.png` });
    }
    await expect(b.getByTestId("reaction")).toHaveCount(0, { timeout: 5000 });
    await a.keyboard.press("Escape");
    await a.keyboard.press("Escape");
    await expect(area).toHaveCount(0);
  });
});
