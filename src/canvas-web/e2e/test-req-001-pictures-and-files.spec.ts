import { readFile } from "node:fs/promises";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";
import { boardId, openBuiltBoard } from "./built-page.ts";

async function openBoard(browser: Browser, id: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  await expect(page.getByTestId("share")).toBeVisible();
  return page;
}

const kinds = (page: Page) => page.evaluate(() => window.__board?.listItems().map(({ kind }) => kind));
/** A red picture, made by the browser itself. */
const redPicture = async (page: Page) =>
  Buffer.from(
    await page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 200, height: 100 });
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#ff0000";
      context.fillRect(0, 0, 200, 100);
      return canvas.toDataURL("image/png").split(",")[1]!;
    }),
    "base64",
  );
/** The colour of the board in the middle of the page. */
const middleColour = async (page: Page) => {
  const { width, height } = page.viewportSize()!;
  const shot = await page.screenshot({ clip: { x: width / 2, y: height / 2, width: 2, height: 2 } });
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = Object.assign(document.createElement("canvas"), { width: 2, height: 2 }).getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, shot.toString("base64"));
};

test.describe("req-001-pictures: people share pictures on a board", () => {
  test("AC-1: a picture shows for everyone on the board", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.getByTestId("picture-file").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: await redPicture(a) });
    await expect.poll(() => kinds(b)).toEqual(["image"]);
    await expect.poll(() => middleColour(b)).toEqual([255, 0, 0]);
    await a.getByTestId("style-alt").click();
    await a.getByTestId("alt-text").fill("A red box");
    await a.keyboard.press("Tab");
    await expect.poll(() => b.evaluate(() => (window.__board?.listItems()[0] as { alt?: string }).alt)).toBe("A red box");
  });

  test("AC-2: a file that is no picture gives a notice", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.getByTestId("picture-file").setInputFiles({ name: "no.png", mimeType: "image/png", buffer: Buffer.from("text") });
    await expect(page.getByTestId("picture-notice")).toContainText("isn't a picture");
    expect(await kinds(page)).toEqual([]);
  });

  test("AC-3: the built page shows a picture under its policy, also in the player", async ({ browser }) => {
    const { page, violations } = await openBuiltBoard(browser, boardId());
    await page.getByTestId("tool-frame").click();
    await page.getByTestId("board-canvas").click({ position: { x: 640, y: 360 } });
    await page.keyboard.press("Escape");
    await page.getByTestId("picture-file").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: await redPicture(page) });
    await expect(page.getByTestId("style-bar")).toBeVisible();
    await page.getByTestId("play").click();
    await expect(page.locator(".player image")).toHaveAttribute("href", /^blob:/);
    expect(violations).toEqual([]);
  });
});

test.describe("req-002-export: a board leaves and comes back as a file", () => {
  test("AC-1, AC-2: saves PNG, SVG, and JSON, and opens the JSON on another board", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.getByTestId("picture-file").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: await redPicture(page) });
    await expect.poll(() => kinds(page)).toEqual(["image"]);
    const save = async (kind: string) => {
      if (!(await page.getByTestId("share-menu").isVisible())) await page.getByTestId("share").click();
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`save-${kind}`).click()]);
      expect(download.suggestedFilename()).toMatch(new RegExp(`^board-.*\\.${kind}$`));
      return readFile(await download.path());
    };
    const png = await save("png");
    const colour = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height }).getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const at = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data];
      return { size: [bitmap.width, bitmap.height], middle: at(bitmap.width / 2, bitmap.height / 2), corner: at(2, 2) };
    }, png.toString("base64"));
    expect(colour).toEqual({ size: [560, 360], middle: [255, 0, 0, 255], corner: [247, 247, 244, 255] });
    expect((await save("svg")).toString()).toMatch(/<image [^>]*href="data:image\/png;base64,/);

    const other = await openBoard(browser, boardId());
    await other.getByTestId("board-file").setInputFiles({ name: "board.json", mimeType: "application/json", buffer: await save("json") });
    await expect.poll(() => kinds(other)).toEqual(["image"]);
    await expect.poll(() => middleColour(other)).toEqual([255, 0, 0]);
  });

  test("0000155 REQ-002 AC-3: the built page saves a PDF with a page for each frame", async ({ browser }) => {
    const { page, violations } = await openBuiltBoard(browser, boardId());
    await page.getByTestId("tool-frame").click();
    await page.getByTestId("board-canvas").click({ position: { x: 640, y: 360 } });
    await page.keyboard.press("Escape");
    // A frame has a style bar too, so the bar that shows next belongs to the picture.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("style-bar")).toBeHidden();
    await page.getByTestId("picture-file").setInputFiles({ name: "red.png", mimeType: "image/png", buffer: await redPicture(page) });
    await expect(page.getByTestId("style-bar")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ControlOrMeta+d");
    await page.keyboard.press("Escape");
    await page.getByTestId("share").click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("save-pdf").click()]);
    expect(download.suggestedFilename()).toMatch(/^board-.*\.pdf$/);
    const file = await readFile(await download.path());
    if (process.env.SHOTS) await download.saveAs(`${process.env.SHOTS}/board.pdf`);
    const text = file.toString("latin1");
    expect(text).toContain("/Count 2 ");
    const start = text.indexOf("stream\n", text.indexOf("/DCTDecode")) + 7;
    const colour = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], { type: "image/jpeg" }));
      const context = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height }).getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      return [...context.getImageData(bitmap.width / 2, bitmap.height / 2, 1, 1).data.slice(0, 3)];
    }, file.subarray(start, text.indexOf("\nendstream", start)).toString("base64"));
    expect(colour[0]).toBeGreaterThan(240);
    expect((colour[1] ?? 255) + (colour[2] ?? 255)).toBeLessThan(20);
    expect(violations).toEqual([]);
  });
});
