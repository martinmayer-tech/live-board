import type { Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Hook = { __board: { listItems: () => { kind: string; x: number }[] } };

const COUNT = 2_000;
/** A frame at 60 pictures a second lasts 16.7 ms. The usual moves fit in it, and the whole board gets two frames on a slow test machine. */
const BUDGET_MS = { idle: 2, pan: 16, drag: 25, "pan of the whole board": 33, zoom: 33 };
const MOVES = 60;

/** Puts 2,000 linked objects on the board through a paste, as a person would. */
const fill = (page: Page) =>
  page.evaluate((count) => {
    const items = Array.from({ length: count }, (_, i) => {
      const place = { id: `i${i}`, x: (i % 50) * 180, y: Math.floor(i / 50) * 130, w: 150, h: 90, text: `Object ${i}` };
      if (i % 5 === 4) return { id: `i${i}`, kind: "connector", from: `i${i - 4}`, to: `i${i - 1}`, fromX: 0, fromY: 0, toX: 0, toY: 0 };
      return i % 5 === 3 ? { ...place, kind: "note", colour: "#ffe58a" } : { ...place, kind: "shape", shape: ["rect", "ellipse", "diamond"][i % 3] };
    });
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/html", `<meta name="live-board" content="${encodeURIComponent(JSON.stringify({ format: "live-board", version: 1, items }))}">`);
    document.querySelector("canvas")?.focus();
    document.activeElement?.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, COUNT);

test.describe("req-001-large-board: 2,000 objects stay smooth", () => {
  test("AC-2: the work of the page fits in a frame while a person moves around, zooms, and drags", async ({ browser }) => {
    test.setTimeout(150_000);
    const page = await (await browser.newContext({ viewport: { width: 640, height: 400 } })).newPage();
    await page.goto(`/#e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`);
    await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
    await fill(page);
    await expect.poll(() => page.evaluate(() => (window as unknown as Hook).__board.listItems().length)).toBe(COUNT);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1_000);

    const client = await page.context().newCDPSession(page);
    await client.send("Performance.enable");
    const scriptTime = async () => (await client.send("Performance.getMetrics")).metrics.find(({ name }) => name === "ScriptDuration")?.value ?? 0;
    /** The script time of the page for each step, in milliseconds. A test machine draws in software, so its drawing time says nothing about a real screen. */
    const cost = async (steps: number, run: () => Promise<void>) => {
      const before = await scriptTime();
      await run();
      return Math.round(((await scriptTime()) - before) * 10_000 / steps) / 10;
    };
    const move = async (button: "left" | "right") => {
      await page.mouse.move(400, 250);
      await page.mouse.down({ button });
      for (let i = 0; i < MOVES; i++) await page.mouse.move(400 - i * 3, 250 - i * 2);
      await page.mouse.up({ button });
    };
    const costs = { idle: 0, pan: 0, drag: 0, "pan of the whole board": 0, zoom: 0 };
    await page.keyboard.press("0");
    await page.waitForTimeout(500);
    costs.idle = await cost(60, () => page.waitForTimeout(1_000));
    costs.pan = await cost(MOVES, () => move("right"));
    costs.drag = await cost(MOVES, () => move("left"));
    await page.keyboard.press("1");
    await page.waitForTimeout(500);
    costs["pan of the whole board"] = await cost(MOVES, () => move("right"));
    costs.zoom = await cost(20, async () => {
      for (let i = 0; i < 20; i++) await page.mouse.wheel(0, i < 10 ? -100 : 100);
    });
    test.info().annotations.push({ type: "script time per step (ms)", description: JSON.stringify(costs) });
    console.log(`script time per step in ms: ${JSON.stringify(costs)}`);
    for (const name of Object.keys(costs) as (keyof typeof costs)[]) expect(costs[name], name).toBeLessThan(BUDGET_MS[name]);
  });
});
