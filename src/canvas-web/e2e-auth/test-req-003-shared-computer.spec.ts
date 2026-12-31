import { expect, test } from "../e2e/boards.ts";
import { boardId, signedInPage, user } from "./sign-in.ts";

test("0000150 req-003-shared-computer AC-1 and AC-2: a shared computer keeps no board, and the next person meets a password form", async ({ browser }) => {
  const context = await browser.newContext();
  const board = boardId("shared");
  const first = await context.newPage();
  await first.goto(`/#${board}`);
  await first.getByTestId("shared-computer").check();
  await first.close();

  const page = await signedInPage(context, board, user(14));
  await page.getByTestId("board-canvas").dblclick({ position: { x: 300, y: 200 } });
  await page.getByTestId("note-editor").fill("on the server only");
  await page.getByTestId("note-editor").press("Enter");
  // A copy would appear within this time.
  await page.waitForTimeout(1000);
  expect(await page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name ?? ""))).toEqual([]);
  // The person walks away with no sign-out.
  await page.close();

  const next = await context.newPage();
  await next.goto(`/#${board}`);
  await expect(next.getByTestId("shared-computer")).toBeChecked();
  await next.getByTestId("sign-in").click();
  await expect(next.locator("#password")).toBeVisible();
});
