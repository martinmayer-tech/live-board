import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { boardId, signedInPage, user } from "./sign-in.ts";
import { expect, test } from "../e2e/boards.ts";

type Hook = { __board: { listItems: () => { kind: string; picture?: string; text?: string }[] } };
const items = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems());
/** One red point, as the smallest picture. */
const RED = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC", "base64");

test("0000168 REQ-003: a person saves all boards with their pictures in one file, and brings one back", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await signedInPage(context, boardId("kept"), user(18));
  await page.getByTestId("board-title").fill("Kept: one");
  await page.getByTestId("board-title").press("Enter");
  await page.getByTestId("picture-file").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: RED });
  await expect.poll(async () => (await items(page)).length).toBe(1);
  const [{ picture } = {}] = await items(page);

  await page.getByTestId("home-link").click();
  await expect(page.getByTestId("backup-save")).toBeEnabled();
  const waiting = page.waitForEvent("download");
  await page.getByTestId("backup-save").click();
  const file = await waiting;
  expect(file.suggestedFilename()).toMatch(/^live-board-backup-\d{4}-\d\d-\d\d\.zip$/);
  await expect(page.getByTestId("backup-notice")).toContainText("The file holds");
  await expect(page.getByTestId("backup-notice")).not.toContainText("didn't load");

  await page.getByTestId("backup-file").setInputFiles({ name: "backup.zip", mimeType: "application/zip", buffer: await readFile(await file.path()) });
  await page.getByTestId("backup-board").filter({ hasText: "Kept one" }).click();
  await expect(page.getByTestId("board-title")).toHaveValue("Kept: one");
  await expect.poll(() => items(page)).toMatchObject([{ kind: "image", picture }]);
  await context.close();
});
