import { expect, test } from "./boards.ts";

interface Hook {
  listNotes: () => { text: string; tags?: string; author?: string }[];
}
const notes = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __board: Hook }).__board.listNotes());

test("0000151 REQ-001 to REQ-003: a person marks text, opens a link, tags a note, and finds it", async ({ page }) => {
  await page.goto(`/#rich-${Date.now()}`);
  const canvas = page.getByTestId("board-canvas");
  await canvas.dblclick({ position: { x: 500, y: 320 } });
  const field = page.getByTestId("note-editor");
  await field.fill("Risk");
  await field.press("ControlOrMeta+a");
  await page.getByTestId("text-tools").getByRole("button", { name: "Bold" }).click();
  await expect(field).toHaveValue("**Risk**");
  await field.press("End");
  await field.press("Shift+Enter");
  await field.pressSequentially("- the plan");
  await field.press("Shift+Enter");
  await field.pressSequentially("second");
  await expect(field).toHaveValue("**Risk**\n- the plan\n- second");
  // The browser takes the marks back one step at a time.
  await field.press("Shift+Enter");
  await field.press("Shift+Enter");
  await expect(field).toHaveValue("**Risk**\n- the plan\n- second\n");
  await field.pressSequentially("[docs](https://a.example/docs)");
  await field.press("Enter");
  await expect(field).toHaveCount(0);

  // A guest has no name of their own to sign with.
  expect((await notes(page))[0]).not.toHaveProperty("author");
  await page.getByTestId("style-web").click();
  const link = page.getByTestId("web-link");
  await expect(link).toHaveText("docs (a.example)");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");

  await page.getByTestId("style-note").click();
  await page.getByTestId("new-tag").fill("urgent");
  await page.getByTestId("new-tag").press("Enter");
  await expect(page.getByTestId("tag")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await notes(page))[0]?.tags).toBe("urgent");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rich.png` });

  await canvas.click({ position: { x: 200, y: 600 } });
  await page.keyboard.press("ControlOrMeta+f");
  await page.getByTestId("find-words").fill("urgent");
  await expect(page.getByTestId("find-count")).toHaveText("1 found");
});
