import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./boards.ts";
import { boardId, BUILT_URL, openBuiltBoard, watchPolicy } from "./built-page.ts";

async function faults(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html.slice(0, 200)}`));
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const ground = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).backgroundColor);

test.describe("0000156 REQ-001: a dark theme", () => {
  test("AC-1 and AC-2: the page follows the computer, and then the person, on every visit", async ({ browser }) => {
    const page = await (await browser.newContext({ colorScheme: "dark" })).newPage();
    await page.goto(`${BUILT_URL}/`);
    await expect(page.getByTestId("home")).toBeVisible();
    expect(await ground(page, ".home")).toBe("rgb(21, 24, 28)");
    expect(await faults(page)).toEqual([]);
    await shot(page, "dark-home");
    await page.getByTestId("theme").selectOption("light");
    expect(await ground(page, ".home")).toBe("rgb(250, 250, 248)");
    await page.reload();
    await expect(page.getByTestId("theme")).toHaveValue("light");
    expect(await ground(page, ".home")).toBe("rgb(250, 250, 248)");
  });

  test("AC-3: the bars, panels, and windows of a dark page have no fault, and what lies on the board stays light", async ({ browser }) => {
    test.setTimeout(90_000);
    const page = await (await browser.newContext({ colorScheme: "dark" })).newPage();
    await page.goto(`${BUILT_URL}/#${boardId()}`);
    await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
    const canvas = page.getByTestId("board-canvas");
    await canvas.click({ position: { x: 640, y: 360 } });
    await page.keyboard.press("n");
    await canvas.click({ position: { x: 640, y: 360 } });
    await page.keyboard.type("Dark room");
    await page.keyboard.press("Escape");
    // REQ-004 AC-1: Escape ends the writing and keeps the words.
    await expect(page.getByTestId("note-editor")).toHaveCount(0);
    await canvas.press("ControlOrMeta+f");
    await page.getByTestId("find-words").fill("Dark room");
    await expect(page.getByTestId("find-count")).toContainText("1");
    await page.keyboard.press("Escape");
    expect(await ground(page, ".bar")).toBe("rgb(31, 36, 43)");
    expect(await page.locator(".overlay").first().evaluate((element) => getComputedStyle(element).colorScheme)).toBe("light");
    for (const id of ["tool-templates", "keys", "share", "find", "talk", "tool-shapes", "tool-stamps", "style-colour", "style-arrange", "comments-toggle", "history", "map"]) {
      const button = page.getByTestId(id);
      if (!(await button.count())) continue;
      await button.first().click();
      await page.waitForTimeout(150);
      expect(await faults(page), id).toEqual([]);
      await shot(page, `dark-${id}`);
      if (await page.locator("dialog[open]").count()) await page.getByRole("button", { name: /^Close|Back to the board/ }).first().click();
      else await button.first().click();
    }
  });
});

test.describe("0000156 REQ-002 and REQ-003: an app that installs and opens offline", () => {
  test("REQ-002 AC-1: the browser finds an app with a name, a start, and icons that load", async ({ browser }) => {
    const { page, violations } = await openBuiltBoard(browser, boardId());
    const client = await page.context().newCDPSession(page);
    const { installabilityErrors } = await client.send("Page.getInstallabilityErrors");
    // A private window, which each test uses, installs nothing.
    expect(installabilityErrors.map(({ errorId }) => errorId).filter((id) => id !== "in-incognito")).toEqual([]);
    const { errors } = await client.send("Page.getAppManifest");
    expect(errors).toEqual([]);
    expect(violations).toEqual([]);
  });

  test("REQ-003 AC-1: the page and its board open without a network", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const violations = await watchPolicy(page);
    const id = boardId();
    await page.goto(`${BUILT_URL}/#${id}`);
    await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
    await page.getByTestId("board-title").fill("On the train");
    await page.getByTestId("board-title").press("Enter");
    await page.evaluate(async () => void (await navigator.serviceWorker.ready));
    const names = await page.evaluate(async () => {
      const [name = ""] = await caches.keys();
      return (await (await caches.open(name)).keys()).map(({ url }) => new URL(url).pathname);
    });
    expect(names).toContain("/");
    expect(names.every((name) => name === "/" || /^\/(assets\/|icon|manifest)/.test(name))).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("board-title")).toHaveValue("On the train");
    expect(violations).toEqual([]);
    await context.close();
  });
});
