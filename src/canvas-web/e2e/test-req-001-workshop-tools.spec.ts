import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; x: number; y: number; w: number; h: number; text?: string };
type Hook = { __board: { listItems: () => Item[]; camera: () => { x: number; y: number; zoom: number } } };

async function openBoard(browser: Browser, id: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  await expect(page.getByTestId("session-toggle")).toBeVisible();
  return page;
}

const boardId = () => `e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
const items = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems());
const camera = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.camera());

async function writeNote(page: Page, x: number, y: number, text: string): Promise<void> {
  await page.mouse.dblclick(x, y);
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
}

test.describe("req-001-workshop-tools: a group works through a session", () => {
  test("AC-1: a timer runs for everyone", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.getByTestId("session-toggle").click();
    await a.getByTestId("timer-3").click();
    await expect(b.getByRole("timer")).toHaveText(/^(3:00|2:5\d)$/);
    await b.getByRole("button", { name: "Pause" }).click();
    await expect(a.getByRole("button", { name: "Go on" })).toBeVisible();
    await b.getByRole("button", { name: "Stop the timer" }).click();
    await expect(a.getByTestId("timer")).toBeHidden();
  });

  test("AC-2: everyone comes to the view of one person, until they move away", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await expect(b.getByTestId("people").getByRole("button")).toHaveCount(1);
    await a.getByTestId("session-toggle").click();
    await a.getByTestId("lead-toggle").click();
    await expect(b.getByTestId("following-note")).toBeVisible();
    await a.mouse.move(700, 500);
    await a.mouse.down({ button: "right" });
    await a.mouse.move(400, 300, { steps: 5 });
    await a.mouse.up({ button: "right" });
    await expect.poll(async () => (await camera(a)).x).toBeGreaterThan(100);
    const lead = await camera(a);
    await expect.poll(async () => Math.round((await camera(b)).x)).toBe(Math.round(lead.x));
    await b.mouse.move(700, 500);
    await b.mouse.wheel(0, 100);
    await expect(b.getByTestId("following-note")).toBeHidden();
  });
});

test.describe("req-002-write-and-vote: a group writes alone and decides together", () => {
  test("AC-1: a new note stays covered for others until the writing ends", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.getByTestId("session-toggle").click();
    await a.getByTestId("private-toggle").click();
    await a.getByTestId("session-toggle").click();
    await expect(b.getByTestId("private-note")).toBeVisible();
    await writeNote(a, 600, 350, "secret");
    await expect.poll(async () => (await items(b)).map((item) => item.text)).toEqual(["secret"]);
    // A covered note opens no editor.
    await b.mouse.dblclick(600, 350);
    await expect(b.locator("textarea")).toHaveCount(0);
    await a.getByTestId("session-toggle").click();
    await a.getByTestId("private-toggle").click();
    await expect(b.getByTestId("private-note")).toBeHidden();
    await b.mouse.dblclick(600, 350);
    await expect(b.locator("textarea")).toHaveValue("secret");
  });

  test("AC-2: each person sees their own dots, and the vote ends with a ranking", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await writeNote(a, 500, 350, "Ship it");
    await writeNote(a, 800, 350, "Wait");
    await expect.poll(async () => (await items(b)).length).toBe(2);
    await a.getByTestId("session-toggle").click();
    await a.getByTestId("vote-start").click();
    await a.getByTestId("session-toggle").click();
    await expect(b.getByTestId("vote-note")).toContainText("Dots left: 3");
    await a.mouse.click(500, 350);
    await a.mouse.click(800, 350);
    await b.mouse.click(500, 350);
    await b.mouse.click(500, 350);
    await expect(a.getByTestId("vote-badge")).toHaveText(["1", "1"]);
    await expect(b.getByTestId("vote-badge")).toHaveText(["2"]);
    await b.getByTestId("vote-badge").click();
    await expect(b.getByTestId("vote-badge")).toHaveText(["1"]);
    await a.getByTestId("session-toggle").click();
    await a.getByTestId("vote-end").click();
    await expect(a.getByTestId("vote-results").locator("li")).toHaveText([/2\s*Ship it/, /1\s*Wait/]);
    await expect(b.getByTestId("vote-badge")).toHaveText(["2", "1"]);
  });
});
