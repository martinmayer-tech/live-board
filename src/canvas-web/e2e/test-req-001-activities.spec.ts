import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Hook = { __board: { listItems: () => { kind: string; cells?: string }[]; camera: () => { x: number } } };

async function openBoard(browser: Browser, id: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  return page;
}
const boardId = () => `e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
const shot = (page: Page, name: string) => (process.env["SHOTS"] ? page.screenshot({ path: `${process.env["SHOTS"]}/${name}.png` }) : undefined);
const part = (page: Page, name: string) => page.getByTestId(`part-${name}`).locator("summary").click();
async function both(browser: Browser): Promise<[Page, Page]> {
  const id = boardId();
  const pages: [Page, Page] = [await openBoard(browser, id), await openBoard(browser, id)];
  await expect(pages[0].getByTestId("people").getByRole("button")).toHaveCount(1);
  await expect(pages[1].getByTestId("people").getByRole("button")).toHaveCount(1);
  return pages;
}

test.describe("activities of a session (ADR-0145)", () => {
  test("REQ-001: two people estimate, and the result goes on the board", async ({ browser }) => {
    const [a, b] = await both(browser);
    await a.getByTestId("session-toggle").click();
    await part(a, "poll");
    await a.getByTestId("poll-question").fill("How big is the export?");
    await a.getByRole("button", { name: "Points" }).click();
    await shot(a, "poll-form");
    await a.getByTestId("poll-start").click();
    await a.getByTestId("session-toggle").click();
    await a.getByTestId("poll").getByRole("button", { name: "3", exact: true }).click();
    await b.getByTestId("poll").getByRole("button", { name: "8", exact: true }).click();
    await expect(a.getByTestId("poll-count")).toContainText("2 people answered");
    await expect(a.getByTestId("poll-result")).toBeHidden();
    await shot(a, "poll-open");
    await a.getByTestId("poll-end").click();
    await expect(b.getByTestId("poll-range")).toHaveText("The average is 5.5, from 3 to 8.");
    await shot(b, "poll-result");
    expect((await new AxeBuilder({ page: b }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    await a.getByTestId("poll-keep").click();
    await expect.poll(() => b.evaluate(() => (window as unknown as Hook).__board.listItems().map(({ kind, cells }) => [kind, cells?.split("\n")[0]]))).toEqual([["table", "How big is the export?\tAnswers"]]);
  });

  test("REQ-002: turns and groups reach every page", async ({ browser }) => {
    const [a, b] = await both(browser);
    for (const x of [500, 900]) {
      await a.keyboard.press("Escape");
      await a.getByTestId("tool-frame").click();
      await a.mouse.move(x, 250);
      await a.mouse.down();
      await a.mouse.move(x + 250, 420, { steps: 3 });
      await a.mouse.up();
      await a.keyboard.press("Escape");
    }
    await a.keyboard.press("Escape");
    await a.getByTestId("session-toggle").click();
    await part(a, "turns");
    await a.getByTestId("turns-start").click();
    await expect(b.getByTestId("turns")).toContainText("goes now, 1 of 2");
    await part(a, "groups");
    await a.getByTestId("rooms-start").click();
    await expect(a.getByTestId("room")).toBeVisible();
    await expect(b.getByTestId("room")).toBeVisible();
    await part(a, "music");
    await a.getByTestId("music-calm").click();
    await a.getByTestId("nameless-toggle").click();
    await expect(b.getByTestId("music")).toBeVisible();
    await expect(b.getByTestId("nameless-note")).toBeVisible();
    await shot(a, "session-all");
    expect((await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    const place = (page: Page) => page.evaluate(() => Math.round((window as unknown as Hook).__board.camera().x));
    expect(await place(a)).not.toBe(await place(b));
    await a.getByTestId("rooms-end").click();
    await expect(b.getByTestId("following-note")).toBeVisible();
    await expect(b.getByTestId("room")).toBeHidden();
  });

  test("REQ-003 and REQ-004: names go, and two hands meet", async ({ browser }) => {
    const [a, b] = await both(browser);
    await a.mouse.move(600, 400);
    await b.mouse.move(650, 420);
    await expect(a.getByTestId("remote-cursor")).toBeVisible();
    await a.getByTestId("session-toggle").click();
    await a.getByTestId("nameless-toggle").click();
    await a.getByTestId("session-toggle").click();
    await expect(b.getByTestId("remote-cursor").locator("span")).toHaveText("Somebody");
    for (const page of [a, b]) {
      await page.getByTestId("board-canvas").press("/");
      await page.mouse.move(620, 400);
    }
    await a.getByRole("button", { name: "Raise a hand" }).press("Enter");
    await b.getByRole("button", { name: "Raise a hand" }).press("Enter");
    await expect(a.locator(".rising.five")).toHaveText("🙌");
    await expect(b.locator(".rising.five")).toHaveText("🙌");
    await a.getByTestId("more-emoji").click();
    await a.getByTestId("emoji-search").fill("octopus");
    await a.getByRole("button", { name: "octopus" }).click();
    await expect(b.getByTestId("reaction").filter({ hasText: "🐙" })).toBeVisible();
    await shot(a, "emoji-more");
  });
});
