import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; text?: string; status?: string; cells?: string; x: number; y: number };
type Hook = { __board: { listItems: () => Item[] } };
const items = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems());
const shot = (page: Page, name: string) => (process.env["SHOTS"] ? page.screenshot({ path: `${process.env["SHOTS"]}/${name}.png` }) : undefined);
const faults = async (page: Page) => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations.flatMap(({ id, nodes }) => nodes.map(({ html }) => `${id}: ${html.slice(0, 160)}`));

async function openBoard(page: Page): Promise<void> {
  await page.goto(`/#io-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
}

const open = (page: Page, name: string, text: string) => page.locator('input[type="file"]').first().setInputFiles({ name, mimeType: "", buffer: Buffer.from(text) });
async function save(page: Page, kind: string): Promise<{ name: string; data: Buffer }> {
  await page.getByTestId("share").click();
  const waiting = page.waitForEvent("download");
  await page.getByTestId(`save-${kind}`).click();
  const download = await waiting;
  return { name: download.suggestedFilename(), data: await readFile(await download.path()) };
}

test.describe("work in and out of a board (ADR-0152)", () => {
  test("REQ-001: a CSV file becomes tasks and a table, and the board goes out as rows and as one page", async ({ page }) => {
    await openBoard(page);
    await open(page, "plan.csv", 'Task,Status,Cost\n"Write, then read",doing,12\nSing,done,\n');
    await expect(page.getByTestId("rows-count")).toHaveText("2 notes");
    await page.getByTestId("rows-tasks").click();
    await expect(page.getByTestId("rows-preview").locator("svg text").first()).toBeVisible();
    expect(await faults(page)).toEqual([]);
    await shot(page, "io-rows");
    await page.getByTestId("rows-add").click();
    await expect.poll(async () => (await items(page)).map(({ kind, text, status }) => [kind, text, status])).toEqual([["card", "Write, then read\nCost: 12", "doing"], ["card", "Sing", "done"]]);
    await open(page, "table.tsv", "A\tB\n1\t2\n");
    await page.getByTestId("rows-table").click();
    await page.getByTestId("rows-add").click();
    await expect.poll(async () => (await items(page)).find(({ kind }) => kind === "table")?.cells).toBe("A\tB\n1\t2");

    const rows = await save(page, "csv");
    expect(rows.name).toMatch(/\.csv$/);
    expect(rows.data.toString()).toContain('Task,"Write, then read\nCost: 12"');
    expect(rows.data.toString()).toContain("Kind,Text,Colour");
    await expect(page.getByTestId("share-menu")).toBeHidden();

    // A board with a frame goes out as the page of its frame, or whole on one page.
    await page.getByTestId("board-canvas").focus();
    await page.keyboard.press("f");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await items(page)).some(({ kind }) => kind === "frame")).toBe(true);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    for (const kind of ["pdf", "sheet"]) {
      const { name, data } = await save(page, kind);
      expect(name).toMatch(/\.pdf$/);
      expect(data.toString("latin1").match(/\/Type \/Page /g)).toHaveLength(1);
      await test.info().attach(kind, { body: data, contentType: "application/pdf" });
    }
  });

  test("REQ-002: Ctrl+K does things and finds things, and the find bar puts in other words", async ({ page }) => {
    await openBoard(page);
    await open(page, "words.csv", "Text\nOld plan\nAn old idea\nNew\n");
    await page.getByTestId("rows-add").click();
    await expect.poll(async () => (await items(page)).length).toBe(3);
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("palette-words")).toBeFocused();
    await shot(page, "io-palette");
    expect(await faults(page)).toEqual([]);
    await page.keyboard.type("find and");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("palette")).toBeHidden();
    await expect(page.getByTestId("find-words")).toBeFocused();
    await page.keyboard.type("old");
    await expect(page.getByTestId("find-count")).toHaveText("2 found");
    await page.getByTestId("replace-words").fill("fresh");
    expect(await faults(page)).toEqual([]);
    await shot(page, "io-replace");
    await page.getByTestId("replace-all").click();
    await expect(page.getByTestId("find-count")).toHaveText("2 changed");
    expect((await items(page)).map(({ text }) => text).sort()).toEqual(["An fresh idea", "New", "fresh plan"]);
    await page.getByTestId("undo").click();
    await expect.poll(async () => (await items(page)).map(({ text }) => text).sort()).toEqual(["An old idea", "New", "Old plan"]);

    // From a button the key works as well, and the list goes to an object.
    await page.getByTestId("undo").focus();
    await page.keyboard.press("Control+k");
    await page.keyboard.type("old idea");
    await expect(page.getByRole("option", { selected: true })).toContainText("An old idea");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("style-bar")).toBeVisible();
  });

  test("REQ-003: a board file comes back as a new board from the home page", async ({ page }) => {
    await openBoard(page);
    await open(page, "words.csv", "Text\nKept\n");
    await page.getByTestId("rows-add").click();
    await expect.poll(async () => (await items(page)).length).toBe(1);
    const { data } = await save(page, "json");
    const before = page.url();
    await page.keyboard.press("Control+k");
    await page.keyboard.type("all boards");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("backup")).toBeVisible();
    await page.getByTestId("backup-file").setInputFiles({ name: "My plan.json", mimeType: "application/json", buffer: data });
    await expect(page.getByTestId("backup-board")).toBeVisible();
    expect(await faults(page)).toEqual([]);
    await shot(page, "io-backup");
    await page.getByTestId("backup-board").click();
    await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => (await items(page)).map(({ text }) => text)).toEqual(["Kept"]);
    expect(page.url()).not.toBe(before);
  });
});
