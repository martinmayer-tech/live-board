import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Hook = { __board: { listItems: () => { kind: string; text?: string; notes?: string; skip?: boolean }[]; camera: () => { x: number; y: number; zoom: number } } };
const BUILT = "http://127.0.0.1:4173";

async function openBoard(browser: Browser, id: string, origin = "", options = {}): Promise<Page> {
  const page = await (await browser.newContext(options)).newPage();
  await page.goto(`${origin}/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  return page;
}
const boardId = () => `e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
const shot = (page: Page, name: string) => (process.env["SHOTS"] ? page.screenshot({ path: `${process.env["SHOTS"]}/${name}.png` }) : undefined);
const faults = async (page: Page) => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
async function addScreens(page: Page): Promise<void> {
  await page.getByTestId("tool-templates").click();
  await page.getByTestId("template-mobile-app").click();
  await expect(page.getByTestId("play")).toBeVisible();
}

test.describe("slides, talks, and walks (ADR-0146)", () => {
  test("REQ-001: a person orders the slides, hides one, and reads notes in a window of their own", async ({ browser }) => {
    const page = await openBoard(browser, boardId(), BUILT);
    const errors: string[] = [];
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    await addScreens(page);
    await page.getByTestId("present").click();
    const panel = page.getByTestId("present-panel");
    await panel.getByRole("button", { name: "Notes of Home" }).click();
    await page.getByTestId("notes-field").fill("Say why the home page is short.");
    await page.getByTestId("notes-field").blur();
    await panel.getByRole("button", { name: "Move Home up" }).click();
    await expect(panel.locator(".slide-name").first()).toHaveText("Home");
    await panel.getByRole("button", { name: "Notes of Detail" }).click();
    await page.getByTestId("slide-plays").last().click();
    await shot(page, "slides-panel");
    expect(await faults(page)).toEqual([]);
    await page.getByTestId("present-close").click();
    await page.getByTestId("board-canvas").press("Escape");
    await page.getByTestId("play").click();
    await expect(page.getByTestId("player-place")).toHaveText("Home (1 of 2)");
    const opens = page.waitForEvent("popup");
    await page.getByTestId("player-notes").click();
    const notes = await opens;
    await expect(notes.getByTestId("speaker-notes")).toHaveText("Say why the home page is short.");
    await expect(notes.getByRole("heading", { level: 2 })).toHaveText("Next: Sign in");
    await expect(notes.getByTestId("speaker-notes")).toHaveCSS("font-size", "22px");
    await shot(notes, "speaker");
    await notes.keyboard.press("ArrowRight");
    await expect(page.getByTestId("player-place")).toHaveText("Sign in (2 of 2)");
    await expect(page.getByTestId("player-next")).toBeDisabled();
    await expect(notes.getByTestId("speaker-notes")).toHaveText("This slide has no notes.");
    const closes = notes.waitForEvent("close");
    await page.getByTestId("player-close").click();
    await closes;
    expect(errors).toEqual([]);
  });

  test("REQ-002: everyone sees the slide and the light of the presenter, and each person may leave", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await addScreens(a);
    await expect(a.getByTestId("people").getByRole("button")).toHaveCount(1);
    await a.getByTestId("board-canvas").press("Escape");
    await a.getByTestId("play").click();
    await a.getByTestId("player-everyone").click();
    await expect(b.getByTestId("talk-place")).toContainText("presents: Sign in (1 of 3)");
    await a.keyboard.press("ArrowRight");
    await expect(b.getByTestId("talk-place")).toContainText("Home (2 of 3)");
    await a.mouse.move(640, 300);
    await a.mouse.move(650, 310);
    await expect(b.getByTestId("laser")).toBeVisible();
    await shot(b, "talk");
    expect(await faults(b)).toEqual([]);
    await b.getByTestId("talk-leave").click();
    await expect(b.getByTestId("talk-screen")).toBeHidden();
    await b.getByTestId("talk-join").click();
    await expect(b.getByTestId("talk-screen")).toBeVisible();
    await a.keyboard.press("l");
    await a.mouse.move(660, 320);
    await expect(a.getByTestId("laser")).toBeVisible();
    await a.getByTestId("player-close").click();
    await expect(b.getByTestId("talk-screen")).toBeHidden();
    await expect(b.getByTestId("talk-note")).toBeHidden();
  });

  test("REQ-003: a person records a walk, and another one plays it", async ({ browser }) => {
    const id = boardId();
    const [a, b] = [await openBoard(browser, id), await openBoard(browser, id)];
    await a.getByTestId("present").click();
    await expect(a.getByText("Nobody recorded a walk yet.")).toBeVisible();
    await a.getByTestId("walk-title").fill("The plan");
    await a.getByTestId("walk-voice").click();
    await a.getByTestId("walk-record").click();
    await expect(a.getByTestId("walk-bar")).toContainText("Recording what you show");
    await shot(a, "recording");
    await a.mouse.move(400, 300);
    await a.waitForTimeout(300);
    await a.mouse.move(500, 350, { steps: 5 });
    await a.mouse.wheel(300, 200);
    await a.waitForTimeout(500);
    const end = await a.evaluate(() => (window as unknown as Hook).__board.camera());
    expect(end.x).not.toBe(0);
    await a.getByTestId("walk-finish").click();
    await expect(a.getByTestId("walk")).toContainText("The plan");

    await b.getByTestId("present").click();
    await b.getByTestId("walk-play").click();
    await expect(b.getByTestId("walk-bar")).toContainText("The plan");
    await expect(b.getByTestId("walk-pointer")).toBeVisible();
    await shot(b, "walk");
    await expect(b.getByTestId("walk-pause")).toHaveAccessibleName("Play", { timeout: 10_000 });
    const seen = await b.evaluate(() => (window as unknown as Hook).__board.camera());
    expect(Math.abs(seen.x - end.x)).toBeLessThan(2);
    expect(await faults(b)).toEqual([]);
    await b.getByTestId("walk-close").click();
    await expect(b.getByTestId("walk-pointer")).toBeHidden();
    await b.getByTestId("present").click();
    await b.getByTestId("walk-delete").click();
    await shot(b, "walks-panel");
    await b.getByTestId("walk-delete-sure").click();
    await expect(b.getByTestId("walk")).toBeHidden();
  });

  test("REQ-003: a walk carries a voice", async ({ playwright, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium gives the tests a microphone");
    const executablePath = test.info().project.use.launchOptions?.executablePath;
    const browser = await playwright.chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], ...(executablePath ? { executablePath } : {}) });
    const page = await openBoard(browser, boardId(), BUILT, { permissions: ["microphone"] });
    await page.getByTestId("present").click();
    await page.getByTestId("walk-record").click();
    await expect(page.getByTestId("walk-bar")).toContainText("what you show and say");
    await page.waitForTimeout(1200);
    await page.getByTestId("walk-finish").click();
    await expect(page.getByTestId("walk")).not.toContainText("no sound");
    await page.getByTestId("walk-play").click();
    await expect(page.getByTestId("walk-pause")).toHaveAccessibleName("Pause");
    await expect(page.getByTestId("walk-notice")).toBeHidden();
    await expect(page.getByTestId("present-panel")).toBeHidden();
    await expect(page.getByTestId("walk-pause")).toHaveAccessibleName("Play", { timeout: 10_000 });
    await browser.close();
  });
});
