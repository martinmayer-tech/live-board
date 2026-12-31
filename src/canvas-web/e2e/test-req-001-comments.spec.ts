import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

async function openBoard(browser: Browser, id: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  await expect(page.getByTestId("comments-toggle")).toBeVisible();
  return page;
}

const boardId = () => `e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

test.describe("req-001-comments: people talk about a place on the board", () => {
  test("AC-1: a comment shows for others, who answer and resolve it", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.getByTestId("tool-comment").click();
    await a.mouse.click(500, 300);
    await a.keyboard.type("Is this right?");
    await a.keyboard.press("Enter");
    await b.getByTestId("pin").click();
    await expect(b.getByTestId("message")).toContainText("Is this right?");
    await b.getByTestId("comment-text").fill("Yes");
    await b.getByTestId("comment-send").click();
    await expect(a.getByTestId("message")).toHaveCount(2);
    await b.getByTestId("thread-resolve").click();
    await expect(b.getByTestId("pin")).toHaveCount(0);
    await a.getByRole("button", { name: "Close", exact: true }).click();
    await expect(a.getByTestId("pin")).toHaveCount(0);
  });

  test("AC-2: a pin moves with its note, and the list finds it again", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.mouse.dblclick(500, 300);
    await page.keyboard.type("Plan");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await page.getByTestId("tool-comment").click();
    await page.mouse.click(560, 340);
    await page.keyboard.type("Too vague");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("thread")).toHaveCount(0);
    const before = (await page.getByTestId("pin").boundingBox())!;
    await page.keyboard.down("Control");
    await page.mouse.move(640, 400);
    await page.mouse.down();
    await page.mouse.move(740, 450, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up("Control");
    const after = (await page.getByTestId("pin").boundingBox())!;
    expect([Math.round(after.x - before.x), Math.round(after.y - before.y)]).toEqual([100, 50]);
    await page.getByTestId("comments-toggle").click();
    await page.getByTestId("thread-list").getByRole("button", { name: /Too vague/ }).click();
    await expect(page.getByTestId("thread")).toContainText("Too vague");
  });
});
