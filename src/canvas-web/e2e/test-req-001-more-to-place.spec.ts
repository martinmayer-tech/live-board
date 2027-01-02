import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; x: number; y: number; w: number; h: number; text?: string; colour?: string; shape?: string; fill?: string; stamp?: string; name?: string; language?: string; dark?: boolean };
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
const shot = (page: Page, name: string) => (process.env["SHOTS"] ? page.screenshot({ path: `${process.env["SHOTS"]}/${name}.png` }) : undefined);

test.describe("more to place (ADR-0144)", () => {
  test("REQ-001: shapes come in groups, and the other browser draws them", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.getByTestId("tool-shapes").click();
    await expect(a.getByRole("group", { name: "Process (BPMN)" })).toBeVisible();
    await shot(a, "shapes");
    await a.getByTestId("shape-gatewayAll").click();
    await a.mouse.click(700, 300);
    await a.keyboard.press("Escape");
    await a.getByTestId("tool-shapes").click();
    await a.getByTestId("shape-tape").click();
    await a.mouse.click(700, 500);
    await a.keyboard.press("Escape");
    await expect.poll(() => items(b)).toMatchObject([{ shape: "gatewayAll" }, { shape: "tape", fill: "#ffe58a", stroke: "none" }]);
  });

  test("REQ-002: a person writes code with new lines, and picks its language", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.keyboard.press("Escape");
    await page.getByTestId("tool-code").click();
    await page.mouse.click(650, 300);
    await page.keyboard.type("function add(a, b) {");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.type("// The sum of both");
    await page.keyboard.press("Enter");
    await page.keyboard.type('return a + b + 10 + "px";');
    await shot(page, "code-edit");
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await items(page))[0]?.text).toBe('function add(a, b) {\n  // The sum of both\n  return a + b + 10 + "px";');
    await page.getByTestId("style-code").click();
    await page.getByTestId("code-language").selectOption("javascript");
    await page.getByTestId("code-dark").click();
    await expect.poll(() => items(page)).toMatchObject([{ kind: "code", language: "javascript", dark: true }]);
    await shot(page, "code");
  });

  test("REQ-003: a word finds an icon and an emoji", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.getByTestId("tool-stamps").click();
    await expect(page.getByTestId("icon-choices")).toBeVisible();
    await shot(page, "choices");
    await page.getByTestId("choice-search").fill("idea");
    await page.getByTestId("icon-choices").getByRole("button", { name: "lightbulb", exact: true }).click();
    await page.mouse.click(700, 300);
    await expect.poll(() => items(page)).toMatchObject([{ kind: "icon", name: "lightbulb", w: 64 }]);
    await page.getByTestId("style-line").click();
    await page.getByRole("button", { name: "Strong blue" }).click();
    await page.getByTestId("tool-stamps").click();
    await page.getByTestId("choice-search").fill("avocado");
    await page.getByTestId("emoji-choices").getByRole("button", { name: "avocado" }).click();
    await page.mouse.click(800, 300);
    await expect.poll(() => items(page)).toMatchObject([{ kind: "icon", stroke: "#2f5bd3" }, { kind: "stamp", stamp: "🥑" }]);
    await page.keyboard.press("Escape");
    await shot(page, "icon");
  });

  test("REQ-004: a list becomes notes of the chosen colour, and objects keep to the grid", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.getByTestId("tool-note").click();
    await page.getByTestId("note-tools").getByRole("button", { name: "Blue" }).click();
    await shot(page, "note-tools");
    await page.getByTestId("notes-from-list").click();
    await page.getByTestId("note-list-text").fill("- Plan the day\n- Ask ten people\n\n3. Write it up");
    await expect(page.getByTestId("note-list")).toContainText("This list makes 3 notes.");
    await shot(page, "note-list");
    await page.getByTestId("note-list-add").click();
    await expect.poll(async () => (await items(page)).map(({ text, colour }) => [text, colour])).toEqual([["Plan the day", "#b5d6ff"], ["Ask ten people", "#b5d6ff"], ["Write it up", "#b5d6ff"]]);

    await page.getByTestId("keys").click();
    await page.getByTestId("grid").selectOption("lines");
    await page.getByTestId("grid-snap").check();
    await page.keyboard.press("Escape");
    await shot(page, "grid");
    await page.reload();
    await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("tool-shapes").click();
    await page.getByTestId("shape-rect").click();
    await page.mouse.click(903, 611);
    await expect.poll(async () => (await items(page)).filter(({ kind }) => kind === "shape").map(({ x, y }) => [x % 16, y % 16].map(Math.abs))).toEqual([[0, 0]]);
  });

  test("the new panels pass the accessibility rules", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    const check = async () => expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    await page.getByTestId("tool-shapes").click();
    await check();
    await page.getByTestId("tool-stamps").click();
    await expect(page.getByTestId("icon-choices")).toBeVisible();
    await check();
    await page.getByTestId("tool-note").click();
    await check();
    await page.getByTestId("notes-from-list").click();
    await check();
  });
});
