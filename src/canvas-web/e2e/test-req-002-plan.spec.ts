import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; x: number; y: number; text?: string; status?: string; person?: string; start?: string; due?: string; effort?: number; tags?: string; steps?: string; from?: string; to?: string };
type Hook = { __board: { listItems: () => Item[] } };
const items = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems());
const task = async (page: Page, text: string) => (await items(page)).find((item) => item.kind === "card" && item.text?.startsWith(text));
const shot = (page: Page, name: string) => (process.env["SHOTS"] ? page.screenshot({ path: `${process.env["SHOTS"]}/${name}.png` }) : undefined);
const day = (by: number) => new Date(Date.now() + by * 86_400_000).toISOString().slice(0, 10);

async function openKanban(page: Page): Promise<void> {
  await page.goto(`/#plan-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`);
  await page.getByTestId("tool-templates").click();
  await page.getByTestId("template-kanban").click();
  await expect.poll(async () => (await items(page)).filter((item) => item.kind === "card").length).toBe(3);
}

test.describe("the plan of a board (ADR-0150)", () => {
  test("REQ-001 and REQ-002: a person plans tasks in lanes, and the cards move on the board", async ({ page }) => {
    await openKanban(page);
    await page.getByTestId("plan").click();
    const plan = page.getByTestId("plan-window");
    const lane = (name: string) => plan.getByRole("region", { name, exact: true });
    await expect(plan.getByTestId("plan-count")).toHaveText("3 tasks");
    const before = await task(page, "Write");
    await lane("To do").getByRole("listitem").filter({ hasText: "Write" }).dragTo(lane("Review"));
    await expect.poll(async () => (await task(page, "Write"))?.status).toBe("review");
    expect((await task(page, "Write"))?.x).toBeGreaterThan(before?.x ?? 0);
    await lane("Blocked").getByTestId("plan-new").fill("Call the harbour");
    await page.keyboard.press("Enter");
    await lane("Blocked").getByTestId("lane-move").selectOption("doing");
    await expect.poll(async () => (await task(page, "Call"))?.status).toBe("doing");

    const side = plan.getByTestId("plan-side");
    await expect(side).toBeVisible();
    await side.getByTestId("task-effort").fill("2,5");
    await side.getByTestId("task-effort").press("Enter");
    await side.getByTestId("new-tag").fill("harbour");
    await side.getByTestId("new-tag").press("Enter");
    for (const step of ["find the number", "call"]) {
      await side.getByTestId("new-step").fill(step);
      await side.getByTestId("new-step").press("Enter");
    }
    await side.getByTestId("step-done").first().check();
    await side.getByTestId("task-due").fill(day(3));
    await side.getByTestId("wait-for").selectOption({ index: 1 });
    await expect(side.getByTestId("waits")).toBeVisible();
    await expect.poll(() => task(page, "Call")).toMatchObject({ effort: 2.5, tags: "harbour", steps: "- [x] find the number\n- [ ] call", due: day(3) });
    await shot(page, "plan-lanes");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      expect((await new AxeBuilder({ page }).include(".plan-window").analyze()).violations).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: "light" });
    await plan.getByTestId("plan-by").selectOption("tag");
    await expect(lane("harbour").getByRole("listitem")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(plan).toBeHidden();
    await shot(page, "plan-board");
  });

  test("REQ-002: a table sorts tasks and changes several together", async ({ page }) => {
    await openKanban(page);
    await page.getByTestId("plan").click();
    await page.getByTestId("plan-table").click();
    const plan = page.getByTestId("plan-window");
    const names = () => plan.getByTestId("plan-task").allTextContents();
    await plan.getByTestId("sort-title").click();
    const up = await names();
    await plan.getByTestId("sort-title").click();
    expect(await names()).toEqual([...up].reverse());
    await plan.getByTestId("plan-all").check();
    await expect(plan.getByTestId("plan-side")).toContainText("3 tasks");
    await plan.getByTestId("task-person").fill("Ada");
    await plan.getByTestId("task-person").press("Enter");
    await expect.poll(async () => (await items(page)).filter((item) => item.person === "Ada").length).toBe(3);
    await plan.getByTestId("plan-person").selectOption("Ada");
    await plan.getByTestId("plan-words").fill("write");
    await expect(plan.getByTestId("plan-row")).toHaveCount(1);
    await shot(page, "plan-table");
    expect((await new AxeBuilder({ page }).include(".plan-window").analyze()).violations).toEqual([]);
    await plan.getByTestId("plan-keep").click();
    await expect.poll(async () => (await items(page)).filter((item) => item.kind === "table").length).toBe(1);
  });

  test("REQ-003: a drag and the keys move a task on the timeline, and a clash stands out", async ({ page }) => {
    await openKanban(page);
    await page.getByTestId("plan").click();
    const plan = page.getByTestId("plan-window");
    await plan.getByTestId("plan-time").click();
    await expect(plan.getByTestId("plan-rest")).toContainText("3 tasks without a day here");
    await plan.getByTestId("plan-today").first().click();
    const bar = plan.getByTestId("plan-bar").first();
    await expect(bar).toBeVisible();
    await plan.getByTestId("scale-day").click();
    const today = (await items(page)).find((item) => item.start)?.start ?? "";
    const plus = (by: number) => new Date(Date.parse(today) + by * 86_400_000).toISOString().slice(0, 10);
    const dated = async () => (await items(page)).filter((item) => item.start).map(({ start, due }) => [start, due]);
    const drag = async (locator: ReturnType<Page["getByTestId"]>, by: number) => {
      const box = await locator.boundingBox();
      if (!box) throw new Error("no box");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + by, box.y + box.height / 2, { steps: 5 });
      await page.mouse.up();
    };
    await drag(bar, 80);
    await expect.poll(dated).toEqual([[plus(2), plus(3)]]);
    await expect(plan.getByTestId("plan-side")).toBeHidden();
    await drag(bar.getByTestId("grip-end"), 120);
    await expect.poll(dated).toEqual([[plus(2), plus(6)]]);
    await bar.focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Shift+ArrowRight");
    await expect.poll(dated).toEqual([[plus(1), plus(6)]]);

    await plan.getByTestId("plan-today").first().click();
    await expect(plan.getByTestId("plan-bar")).toHaveCount(2);
    await plan.getByTestId("plan-rest").getByTestId("plan-task").click();
    await plan.getByTestId("plan-bar").first().click();
    await plan.getByTestId("wait-for").selectOption({ index: 1 });
    await expect(plan.locator(".time-bar.clash")).toHaveCount(1);
    await expect(plan.locator(".time-links .clash")).toHaveCount(1);
    await shot(page, "plan-time");
    expect((await new AxeBuilder({ page }).include(".plan-window").analyze()).violations).toEqual([]);
    await page.setViewportSize({ width: 390, height: 780 });
    await shot(page, "plan-phone");
  });

  test("REQ-001: people estimate a task together", async ({ page }) => {
    await openKanban(page);
    await page.getByTestId("plan").click();
    await page.getByTestId("plan-window").getByTestId("plan-task").first().click();
    await page.getByTestId("plan-show").click();
    await expect(page.getByTestId("plan-window")).toBeHidden();
    await page.getByTestId("style-task").click();
    await shot(page, "plan-panel");
    await page.getByTestId("task-estimate").click();
    await page.getByTestId("poll").getByRole("button", { name: "5", exact: true }).click();
    await page.getByTestId("poll-end").click();
    await page.getByTestId("poll-effort").click();
    await expect.poll(async () => (await items(page)).filter((item) => item.effort === 5).length).toBe(1);
  });

  test("REQ-002 and REQ-003: a plan of 500 tasks opens and changes its view at once", async ({ page }) => {
    await page.goto(`/#many-${Date.now().toString(36)}`);
    await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await page.evaluate((today) => {
      const items = Array.from({ length: 500 }, (_, i) => ({ id: `t${i}`, kind: "card", x: (i % 25) * 280, y: Math.floor(i / 25) * 150, w: 240, h: 120, text: `Task ${i}`, person: `Person ${i % 9}`, due: today, effort: i % 8 }));
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/html", `<meta name="live-board" content="${encodeURIComponent(JSON.stringify({ format: "live-board", version: 1, items }))}">`);
      document.querySelector("canvas")?.focus();
      document.activeElement?.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    }, day(2));
    await expect.poll(async () => (await items(page)).length).toBe(500);
    const timed = async (testId: string, shown: string) => {
      const start = Date.now();
      await page.getByTestId(testId).click();
      await expect(page.getByTestId(shown)).toHaveCount(500);
      return Date.now() - start;
    };
    const times = [await timed("plan", "lane-move"), await timed("plan-table", "plan-row"), await timed("plan-time", "plan-bar")];
    console.log(`plan of 500 tasks: ${times.join(", ")} ms`);
    expect(Math.max(...times)).toBeLessThan(8000);
  });
});
