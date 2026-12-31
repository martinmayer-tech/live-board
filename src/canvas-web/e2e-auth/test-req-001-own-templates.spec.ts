import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { boardId, signedInPage, user } from "./sign-in.ts";
import { expect, test } from "../e2e/boards.ts";

type Hook = { __board: { listItems: () => { kind: string; picture?: string; text?: string }[] } };
const items = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems());

async function faults(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html.slice(0, 200)}`));
}

/** A small picture that the page draws. */
const redPicture = async (page: Page): Promise<Buffer> =>
  Buffer.from(
    await page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 120, height: 80 });
      const pen = canvas.getContext("2d")!;
      pen.fillStyle = "#d62828";
      pen.fillRect(0, 0, 120, 80);
      return canvas.toDataURL("image/png").split(",")[1] ?? "";
    }),
    "base64",
  );

test("0000155 REQ-001 and REQ-003: a person keeps a template with a picture, starts from it, and copies the picture on", async ({ browser }) => {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await signedInPage(context, boardId("own"), user(15));
  await page.getByTestId("picture-file").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: await redPicture(page) });
  await expect.poll(async () => (await items(page)).length).toBe(1);
  const [{ picture } = {}] = await items(page);

  // The keyboard goes back to the board first, so the copy is of the picture.
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+c");
  const other = await signedInPage(context, boardId("own-other"), user(15));
  await other.getByTestId("board-canvas").click({ position: { x: 900, y: 200 } });
  await other.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => items(other)).toMatchObject([{ kind: "image", picture }]);
  await expect(other.getByTestId("picture-notice")).toBeHidden();

  await page.keyboard.press("Escape");
  await page.getByTestId("share").click();
  await page.getByTestId("keep-template").click();
  await page.getByTestId("template-name").fill("Our red start");
  expect(await faults(page)).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/keep-template.png` });
  await page.getByTestId("template-keep").click();
  await expect(page.getByRole("alert")).toContainText("under Yours");

  await page.getByTestId("home-link").click();
  await page.getByTestId("all-templates").click();
  await expect(page.getByTestId("own-template")).toBeEnabled();
  expect(await faults(page)).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/own-templates.png` });
  await page.getByTestId("own-template").click();
  await expect(page.getByTestId("board-title")).toHaveValue("Our red start");
  await expect.poll(() => items(page)).toMatchObject([{ kind: "image", picture }]);

  await other.getByTestId("tool-templates").click();
  await other.getByTestId("own-template").click();
  await expect.poll(async () => (await items(other)).length).toBe(2);
  await other.getByTestId("tool-templates").click();
  await other.getByTestId("template-remove").click();
  await other.getByTestId("template-remove-yes").click();
  await expect(other.getByTestId("own-templates")).toHaveCount(0);
  await context.close();
});
