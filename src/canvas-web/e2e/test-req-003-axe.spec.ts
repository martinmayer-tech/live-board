import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Hook = { __board: { listItems: () => { id: string; kind: string; text?: string; x: number; y: number; w: number; h: number }[] } };

async function openBoard(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  return page;
}

/** The rules of WCAG 2.2, levels A and AA, that a machine can check. */
async function faults(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html.slice(0, 200)}`));
}

test.describe("req-003-axe: the page meets WCAG 2.2 AA as far as a machine can tell", () => {
  test("AC-1: the home page and each part of a board have no fault", async ({ browser }) => {
    test.setTimeout(90_000);
    const home = await (await browser.newContext()).newPage();
    await home.goto("/");
    await expect(home.getByTestId("new-board")).toBeVisible();
    expect(await faults(home), "home page").toEqual([]);

    const page = await openBoard(browser);
    expect(await faults(page), "blank board").toEqual([]);
    const canvas = page.getByTestId("board-canvas");
    for (const [name, open] of [
      ["templates", () => page.getByTestId("tool-templates").click()],
      ["diagram", async () => {
        await page.getByTestId("tool-templates").click();
        await page.getByTestId("diagram-open").click();
      }],
      ["keys", () => page.getByTestId("keys").click()],
    ] as const) {
      await open();
      expect(await faults(page), name).toEqual([]);
      await page.keyboard.press("Escape");
    }
    for (const id of ["tool-shapes", "tool-pen", "tool-stamps", "tool-parts", "session-toggle", "share", "comments-toggle", "find", "talk", "map"]) {
      const button = page.getByTestId(id);
      if (!(await button.count())) throw new Error(`no button ${id}`);
      await button.click();
      expect(await faults(page), id).toEqual([]);
      await button.click();
    }
    await canvas.focus();
    for (const key of ["Escape", "Escape", "r", "Enter"]) await page.keyboard.press(key);
    await page.keyboard.type("Plan");
    expect(await faults(page), "writing").toEqual([]);
    await page.keyboard.press("Control+Enter");
    await expect(page.getByTestId("style-bar")).toBeVisible();
    expect(await faults(page), "selection").toEqual([]);
    await canvas.focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("c");
    await page.keyboard.press("Enter");
    await page.getByTestId("comment-text").fill("Good");
    expect(await faults(page), "comment").toEqual([]);
    await page.getByTestId("comment-send").click();
    await page.getByTestId("comment-text").fill("Better");
    await page.getByTestId("comment-send").click();
    await expect(page.getByTestId("message")).toHaveCount(2);
    expect(await faults(page), "thread").toEqual([]);
  });

  test("AC-2: a person draws, joins, and changes a diagram with the keyboard alone", async ({ browser }) => {
    const page = await openBoard(browser);
    const items = () => page.evaluate(() => (window as unknown as Hook).__board.listItems());
    const status = page.getByTestId("selection-status");
    // The Tab key reaches the board, and leaves it again.
    for (let i = 0; i < 40; i++) {
      if (await page.evaluate(() => document.activeElement?.tagName === "CANVAS")) break;
      await page.keyboard.press("Tab");
    }
    await expect(page.getByTestId("board-canvas")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("board-canvas")).not.toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("r");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Plan");
    await page.keyboard.press("Control+Enter");
    await expect(status).toHaveText("Rectangle: Plan");
    await page.keyboard.press("Control+ArrowRight");
    await page.keyboard.type("Do");
    await page.keyboard.press("Control+Enter");
    await expect(status).toHaveText("Rectangle: Do");
    const before = (await items()).find((item) => item.text === "Do");
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Alt+ArrowRight");
    const after = (await items()).find((item) => item.text === "Do");
    expect([after?.y, after?.w]).toEqual([(before?.y ?? 0) + 10, (before?.w ?? 0) + 10]);
    await page.keyboard.press("Shift+Tab");
    await expect(status).toHaveText(/Connector|Plan/);
    await page.keyboard.press("?");
    await expect(page.getByTestId("key-list")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("key-list")).toBeHidden();
    await expect(page.getByTestId("board-canvas")).toBeFocused();
    await page.keyboard.press("Control+a");
    await expect(status).toHaveText("3 objects selected");
    await page.keyboard.press("Delete");
    await expect.poll(async () => (await items()).length).toBe(0);
  });
});
