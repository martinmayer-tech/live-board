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
