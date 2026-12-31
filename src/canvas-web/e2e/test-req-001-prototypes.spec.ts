import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; x: number; y: number; w: number; h: number; text?: string; link?: string };
type Hook = { __board: { listItems: () => Item[] } };

async function openBoard(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  return page;
}

const items = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems());

test.describe("req-001-play-frames: people play a prototype", () => {
  test("AC-1: a press on a linked object opens its frame, and Back returns", async ({ browser }) => {
    const page = await openBoard(browser);
    await expect(page.getByTestId("play")).toBeHidden();
    await page.getByTestId("tool-templates").click();
    await page.getByTestId("template-mobile-app").click();
    await page.getByTestId("play").click();
    await expect(page.getByTestId("player-place")).toHaveText("Sign in (1 of 3)");
    await page.getByRole("button", { name: "Go to Home" }).click();
    await expect(page.getByTestId("player-place")).toHaveText("Home (2 of 3)");
    await page.getByRole("button", { name: "Go to Detail" }).first().click();
    await expect(page.getByTestId("player-screen")).toContainText("Say what a person learns");
    await page.getByTestId("player-back").click();
    await expect(page.getByTestId("player-place")).toHaveText("Home (2 of 3)");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByTestId("player-place")).toHaveText("Sign in (1 of 3)");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("player")).toBeHidden();
  });
});

test.describe("req-002-wireframes: people build a screen from parts", () => {
  test("AC-1: a button goes on a phone screen, and opens another frame", async ({ browser }) => {
    const page = await openBoard(browser);
    await page.keyboard.press("f");
    await page.getByTestId("tool-frame").click();
    await page.mouse.move(700, 150);
    await page.mouse.down();
    await page.mouse.move(1000, 400, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press("Escape");
    await page.getByTestId("tool-parts").click();
    await page.getByTestId("part-button").click();
    await page.mouse.click(400, 400);
    const button = (await items(page)).find((item) => item.kind === "shape")!;
    expect([button.x + button.w / 2, button.y + button.h / 2]).toEqual([400, 400]);
    await page.getByTestId("style-link").click();
    await page.getByTestId("link-frame").click();
    const all = await items(page);
    expect(all.find((item) => item.kind === "shape")!.link).toBe(all.find((item) => item.kind === "frame")!.id);
  });
});
