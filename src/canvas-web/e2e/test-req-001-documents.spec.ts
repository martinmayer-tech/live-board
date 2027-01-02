import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; x: number; y: number; w: number; h: number; text?: string };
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
const textOf = async (page: Page) => (await items(page)).find((item) => item.kind === "doc")?.text;
const shot = (page: Page, name: string) => (process.env["SHOTS"] ? page.screenshot({ path: `${process.env["SHOTS"]}/${name}.png` }) : undefined);
const field = (page: Page) => page.getByRole("textbox", { name: "Document" });

const BRIEF = [
  "# Harbour app", "", "A brief for the **first release**, with a [plan](https://example.com/plan).", "", "## Goals", "", "1. Show free berths", "2. Take a booking", "   - by phone",
  "", "- [x] Ask the harbour office", "- [ ] Draw the map", "", "| Who | When |", "| --- | --- |", "| Team blue | Monday |", "| Team red | `soon` |", "", "> Keep it calm.", "", "```", "npm run tide", "```",
].join("\n");

async function dropFile(page: Page, name: string, text: string): Promise<void> {
  const data = await page.evaluateHandle(([name = "", text = ""]) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([text], name));
    return transfer;
  }, [name, text]);
  await page.getByTestId("board-canvas").dispatchEvent("drop", { dataTransfer: data, clientX: 640, clientY: 360 });
}

test.describe("documents (ADR-0149)", () => {
  test("REQ-001 and REQ-002: a person writes a document with its looks, and another writes in it too", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.keyboard.press("Escape");
    await a.getByTestId("tool-doc").click();
    await a.mouse.click(640, 360);
    await field(a).waitFor();
    await a.keyboard.type("# Brief");
    await a.keyboard.press("Enter");
    await a.keyboard.type("- [ ] first");
    await a.keyboard.press("Enter");
    await a.keyboard.type("second");
    await a.keyboard.press("Enter");
    await a.keyboard.press("Enter");
    await a.keyboard.type("some words");
    await a.keyboard.press("Control+b");
    await expect.poll(() => textOf(b)).toBe("# Brief\n- [ ] first\n- [ ] second\nsome **words**");

    await b.mouse.dblclick(640, 360);
    await field(b).waitFor();
    await b.keyboard.press("Control+End");
    await b.keyboard.type(" from B");
    await expect(field(a)).toContainText("from B");
    await a.keyboard.press("Control+z");
    await expect.poll(() => textOf(a)).toContain("from B");
    await field(a).getByRole("checkbox").first().click();
    await expect.poll(() => textOf(b)).toContain("- [x] first");
    await a.getByTestId("doc-level").selectOption("2");
    await expect.poll(() => textOf(b)).toMatch(/^## /m);
    await shot(a, "doc-write");

    await a.keyboard.press("Escape");
    await expect(a.getByTestId("doc-window")).toBeHidden();
    await a.keyboard.press("Enter");
    await expect(a.getByTestId("doc-window")).toBeVisible();
  });

  test("REQ-001 and REQ-003: a Markdown file becomes a document, which a person reads, ticks, and downloads", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await dropFile(page, "brief.md", `${BRIEF}\n\n${"More words for a long page. ".repeat(60)}`);
    await expect.poll(() => items(page)).toMatchObject([{ kind: "doc", w: 440, h: 560 }]);
    await shot(page, "doc-board");
    await page.getByTestId("fit-doc").click();
    await expect.poll(async () => (await items(page))[0]?.h).toBeGreaterThan(700);
    await page.getByTestId("open-doc").click();
    await field(page).waitFor();
    await shot(page, "doc-edit");
    await page.getByTestId("doc-read").click();
    const reader = page.getByTestId("doc-reader");
    await expect(reader.getByRole("heading", { name: "Goals" })).toBeVisible();
    await expect(reader.getByRole("columnheader", { name: "When" })).toBeVisible();
    await expect(reader.getByRole("link", { name: "plan" })).toHaveAttribute("href", "https://example.com/plan");
    await reader.getByRole("checkbox", { name: "Draw the map" }).check();
    await expect.poll(() => textOf(page)).toContain("- [x] Draw the map");
    await shot(page, "doc-read");
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("doc-download").click()]);
    expect(file.suggestedFilename()).toBe("harbour-app.md");
    expect(await readFile(await file.path(), "utf8")).toBe(await textOf(page));
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => (window.print = () => {}));
    await page.getByTestId("doc-print").dispatchEvent("click");
    await expect(page.locator("body > .doc-print").getByRole("heading", { name: "Harbour app" })).toBeVisible();
    await shot(page, "doc-print");
  });

  test("REQ-002: the wide view passes the accessibility check, and pasted words stay in it", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await dropFile(page, "brief.md", BRIEF);
    await page.getByTestId("open-doc").click();
    await field(page).waitFor();
    for (const look of ["write", "read"]) {
      const { violations } = await new AxeBuilder({ page }).include(".doc-window").analyze();
      expect(violations.map(({ id, nodes }) => [look, id, nodes.map((node) => node.html)])).toEqual([]);
      await page.getByTestId("doc-read").click();
    }
    await field(page).click();
    await page.keyboard.press("Control+Home");
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData("text/plain", "Pasted\r\nwords ");
      const inside = document.querySelector("[data-testid=doc-editor]")?.shadowRoot?.activeElement;
      inside?.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, composed: true, cancelable: true }));
    });
    await expect.poll(() => textOf(page)).toMatch(/^Pasted\nwords # Harbour/);
    expect(await items(page)).toHaveLength(1);
  });
});
