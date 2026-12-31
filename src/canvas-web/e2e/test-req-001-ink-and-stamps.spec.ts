import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; x: number; y: number; w: number; h: number; stroke?: string; stamp?: string; highlight?: boolean };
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

async function draw(page: Page, points: [number, number][]): Promise<void> {
  const [first, ...rest] = points;
  await page.mouse.move(...first!);
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(...point, { steps: 5 });
  await page.mouse.up();
}

test.describe("req-001-ink-and-stamps: people draw by hand and react", () => {
  test("AC-1: a stroke in a chosen colour shows in the other browser, and the eraser takes it back", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.getByTestId("tool-pen").click();
    await a.getByRole("button", { name: "Strong red" }).click();
    await draw(a, [[400, 200], [500, 300], [600, 200]]);
    await a.getByTestId("ink-highlighter").click();
    await draw(a, [[400, 400], [600, 400]]);
    await expect.poll(() => items(b)).toMatchObject([{ kind: "ink", stroke: "#d62828", x: 400, w: 200, highlight: false }, { kind: "ink", highlight: true }]);
    await a.getByTestId("ink-eraser").click();
    await draw(a, [[500, 150], [500, 330]]);
    await expect.poll(async () => (await items(b)).length).toBe(1);
  });

  test("AC-2: a stamp moves with the note under it", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.mouse.dblclick(500, 300);
    await page.keyboard.press("Escape");
    await page.getByTestId("tool-stamps").click();
    await page.getByTestId("stamp-rocket").click();
    const note = (await items(page))[0]!;
    await page.mouse.click(note.x + note.w - 30, note.y + 30);
    await page.keyboard.press("Escape");
    const before = await items(page);
    expect(before).toMatchObject([{ kind: "note" }, { kind: "stamp", stamp: "🚀" }]);
    await page.keyboard.down("Control");
    await draw(page, [[note.x + 60, note.y + 80], [note.x + 160, note.y + 180]]);
    await page.keyboard.up("Control");
    const after = await items(page);
    expect(after.map((item, i) => [item.x - before[i]!.x, item.y - before[i]!.y])).toEqual([[100, 100], [100, 100]]);
  });
});
