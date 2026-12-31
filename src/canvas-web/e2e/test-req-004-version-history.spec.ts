import type { Browser, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./boards.ts";

type Hook = { __board: { listItems: () => { text?: string }[] } };

const texts = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems().map((item) => item.text).sort());

async function openBoard(browser: Browser, id: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  await expect(page.getByTestId("history")).toBeVisible();
  return page;
}

async function writeNote(page: Page, x: number, y: number, text: string): Promise<void> {
  await page.mouse.dblclick(x, y);
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
}

test("req-004-version-history: a named version brings back what someone deleted, for everyone", async ({ browser }) => {
  const id = `e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  const [ada, bo] = [await openBoard(browser, id), await openBoard(browser, id)];
  await writeNote(ada, 300, 250, "Keep me");
  await writeNote(ada, 600, 250, "Me too");
  await expect.poll(() => texts(bo)).toEqual(["Keep me", "Me too"]);

  await ada.getByTestId("history").click();
  const history = ada.getByTestId("versions");
  const name = history.getByRole("textbox", { name: "Name the board as it is now" });
  await name.fill("Before the mess");
  await name.press("Enter");
  await expect(history.getByTestId("version").filter({ hasText: "Before the mess" })).toBeVisible();
  await ada.keyboard.press("Escape");
  await expect(history).toHaveCount(0);

  await bo.getByTestId("board-canvas").focus();
  await bo.keyboard.press("Control+a");
  await bo.keyboard.press("Delete");
  await writeNote(bo, 500, 500, "Oops");
  await expect.poll(() => texts(ada)).toEqual(["Oops"]);

  await ada.getByTestId("history").click();
  await history.getByTestId("version").filter({ hasText: "Before the mess" }).click();
  await expect(history.getByTestId("board-canvas")).toBeVisible();
  await expect(history.getByTestId("version-back")).toBeEnabled();
  const { violations } = await new AxeBuilder({ page: ada }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.flatMap(({ id: rule, nodes }) => nodes.map((node) => `${rule}: ${node.html.slice(0, 200)}`))).toEqual([]);
  if (process.env.SHOTS) {
    await ada.waitForTimeout(500);
    await ada.screenshot({ path: `${process.env.SHOTS}/versions.png` });
    await ada.setViewportSize({ width: 390, height: 760 });
    await ada.waitForTimeout(300);
    await ada.screenshot({ path: `${process.env.SHOTS}/versions-phone.png` });
    await ada.setViewportSize({ width: 1280, height: 720 });
  }
  await history.getByTestId("version-back").click();
  await expect(history).toHaveCount(0);
  await expect.poll(() => texts(bo)).toEqual(["Keep me", "Me too"]);

  // The server kept the board from before, and one undo takes the version back out.
  await ada.keyboard.press("Control+z");
  await expect.poll(() => texts(bo)).toEqual(["Oops"]);
});
