import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; text: string; x: number; y: number; w: number; h: number };
type Hook = { __board: { listItems: () => Item[]; camera: () => { x: number; y: number; zoom: number } } };

async function openBoard(browser: Browser, id: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  return page;
}

const boardId = () => `e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
const items = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems());

test.describe("req-002-frames-and-templates: a board starts from a template", () => {
  test("AC-1: a template from the gallery shows in the other browser, and moves by its name", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.getByTestId("tool-templates").click();
    await a.getByLabel("Search templates").fill("swot");
    await expect(a.locator(".template-card")).toHaveCount(1);
    await a.getByTestId("template-swot").click();
    await expect(a.getByTestId("template-gallery")).toBeHidden();
    await expect.poll(async () => (await items(b)).length).toBeGreaterThan(10);

    const before = await items(a);
    const frame = before.find(({ kind }) => kind === "frame")!;
    const camera = await a.evaluate(() => (window as unknown as Hook).__board.camera());
    const [x, y] = [(frame.x + 12 - camera.x) * camera.zoom, (frame.y - 10 - camera.y) * camera.zoom];
    await a.mouse.move(x, y);
    await a.mouse.down();
    await a.mouse.move(x + 30, y + 60);
    await a.mouse.move(x + 60, y + 100);
    await a.mouse.up();
    const moved = 100 / camera.zoom;
    const titles = (list: Item[]) => Object.fromEntries(list.map((item) => [item.id, Math.round(item.y)]));
    const expected = titles(before.map((item) => ({ ...item, y: item.y + moved })));
    await expect.poll(async () => titles(await items(b))).toEqual(expected);
  });

  test("AC-2: Escape closes the gallery, and the frame tool names a frame", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.getByTestId("tool-templates").click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("template-gallery")).toBeHidden();
    await page.getByTestId("tool-frame").click();
    await page.mouse.move(300, 200);
    await page.mouse.down();
    await page.mouse.move(700, 500);
    await page.mouse.up();
    await page.getByTestId("note-editor").fill("Sprint 1");
    await page.keyboard.press("Enter");
    expect(await items(page)).toMatchObject([{ kind: "frame", text: "Sprint 1", w: 400, h: 300 }]);
  });
});
