import type { Page } from "@playwright/test";
import { expect, test } from "./boards.ts";
import { boardId } from "./built-page.ts";

const items = (page: Page) => page.evaluate(() => window.__board?.listItems().length ?? 0);
const cards = (page: Page) => page.getByTestId("board-card");

test.describe("req-001-home-page: a person finds their boards", () => {
  test("AC-2 to AC-4: a board from a template gets a name, which others see and the home page keeps", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByTestId("home")).toContainText("You have no boards yet");
    await page.getByTestId("start-flowchart").click();
    await expect(page).toHaveURL(/#board-[0-9a-f]{16}$/);
    await expect(page.getByTestId("board-title")).toHaveValue("Flowchart");
    await expect.poll(() => items(page)).toBeGreaterThan(5);

    const other = await (await browser.newContext()).newPage();
    await other.goto(page.url());
    await expect(other.getByTestId("board-title")).toHaveValue("Flowchart");
    await page.getByTestId("board-title").fill("How we ship");
    await page.getByTestId("board-title").press("Enter");
    await expect(other.getByTestId("board-title")).toHaveValue("How we ship");
    await expect(page).toHaveTitle("How we ship - Live Board");

    await page.getByTestId("home-link").click();
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText("How we ship");
    await page.getByLabel("Search your boards").fill("nothing like it");
    await expect(cards(page)).toHaveCount(0);
    await page.getByLabel("Search your boards").fill("ship");
    await cards(page).click();
    await expect(page.getByTestId("board-title")).toHaveValue("How we ship");
    await expect.poll(() => items(page)).toBeGreaterThan(5);
  });
});

/** A picture of one pixel, in base64. */
const DOT = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("0000143 REQ-001 AC-3 and REQ-002 AC-1: a copy keeps the pictures under a new name, and the home page forgets a board", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#${boardId()}`);
  await page.getByTestId("board-title").fill("Launch");
  await page.getByTestId("board-title").press("Enter");
  const item = { id: "p1", kind: "image", x: 0, y: 0, w: 80, h: 80, z: 1, picture: "A".repeat(43), text: "A dot" };
  const file = JSON.stringify({ format: "live-board", version: 1, items: [item], pictures: { [item.picture]: `data:image/png;base64,${DOT}` } });
  await page.getByTestId("board-file").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(file) });
  await expect.poll(() => items(page)).toBe(1);
  const first = page.url();
  // A fresh page of the board has no picture yet, and looks elsewhere.
  await page.reload();
  await expect.poll(() => items(page)).toBe(1);
  await page.getByTestId("share").click();
  await page.getByTestId("copy-board").click();
  await expect(page.getByTestId("board-title")).toHaveValue("Copy of Launch");
  expect(page.url()).not.toBe(first);
  await expect.poll(() => items(page)).toBe(1);
  const base = `http://127.0.0.1:1234/api/v1/boards/${new URL(page.url()).hash.slice(1)}/pictures`;
  const id = await page.evaluate(() => (window.__board?.listItems()[0] as { picture: string }).picture);
  expect((await page.request.get(`${base}/${id}`)).status()).toBe(200);

  await page.getByTestId("home-link").click();
  await expect(cards(page)).toHaveCount(2);
  await page.getByLabel("Forget Launch").click();
  await page.getByTestId("board-remove-yes").click();
  await expect(cards(page)).toHaveCount(1);
  await page.reload();
  await expect(cards(page)).toContainText("Copy of Launch");
  await expect(cards(page)).toHaveCount(1);
});

/** Tells the page that it only views, as the server does for a viewer. The sign-in tests run the server's side of it. */
async function asViewer(page: Page): Promise<void> {
  const [full, only] = [Buffer.from("\x0aread-write", "latin1"), Buffer.from("\x08readonly", "latin1")];
  await page.routeWebSocket(/:1234/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => {
      const bytes = Buffer.from(message as Buffer);
      const at = bytes.length - full.length;
      socket.send(at > 0 && bytes.subarray(at).equals(full) ? Buffer.concat([bytes.subarray(0, at), only]) : message);
    });
  });
}

test.describe("req-002-view-only: a viewer looks and changes nothing", () => {
  test("AC-1: the page of a viewer shows the board and no tools", async ({ browser }) => {
    const id = boardId();
    const [owner, viewer] = [await (await browser.newContext()).newPage(), await (await browser.newContext()).newPage()];
    await owner.goto(`/#${id}`);
    await owner.getByTestId("board-canvas").dblclick({ position: { x: 500, y: 300 } });
    await owner.getByTestId("note-editor").fill("for all to see");
    await owner.getByTestId("note-editor").press("Enter");

    await asViewer(viewer);
    await viewer.goto(`/#${id}`);
    await expect(viewer.getByTestId("view-only")).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => items(viewer)).toBe(1);
    for (const gone of ["tool-note", "undo", "session-toggle"]) await expect(viewer.getByTestId(gone)).toHaveCount(0);
    await viewer.getByTestId("board-canvas").dblclick({ position: { x: 300, y: 500 } });
    await viewer.getByTestId("board-canvas").dblclick({ position: { x: 520, y: 320 } });
    await expect(viewer.getByTestId("note-editor")).toHaveCount(0);
    await viewer.getByTestId("board-canvas").press("Delete");
    expect(await items(viewer)).toBe(1);
    await viewer.getByTestId("share").click();
    await expect(viewer.getByTestId("save-png")).toBeEnabled();
    await expect(viewer.getByTestId("open-file")).toHaveCount(0);
  });
});
