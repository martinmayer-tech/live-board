import type { Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

interface Hook {
  listItems: () => { kind: string; [field: string]: unknown }[];
}
const items = (page: Page, kind: string) => page.evaluate((kind) => ((window as unknown as { __board?: Hook }).__board?.listItems() ?? []).filter((item) => item.kind === kind), kind);
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test("0000152 REQ-001: two people write in one table, and change its rows and columns", async ({ page, context }) => {
  const board = `/#table-${Date.now()}`;
  await page.goto(board);
  const canvas = page.getByTestId("board-canvas");
  await canvas.click({ position: { x: 100, y: 650 } });
  await page.keyboard.press("b");
  await canvas.click({ position: { x: 640, y: 360 } });
  const cell = page.getByTestId("note-editor");
  for (const words of ["Option", "For", "Against", "Train", "**Calm**, and no traffic on the way there"]) {
    await cell.fill(words);
    await cell.press("Tab");
  }
  await expect(cell).toHaveAttribute("aria-label", "Row 2, column 3");

  // The other person writes in another cell at the same time.
  const other = await context.newPage();
  await other.goto(board);
  await expect.poll(async () => (await items(other, "table")).length).toBe(1);
  await other.getByTestId("board-canvas").dblclick({ position: { x: 480, y: 402 } });
  await other.getByTestId("note-editor").fill("Car");
  await cell.fill("Slow");
  await other.getByTestId("note-editor").press("Escape");
  await other.getByTestId("board-canvas").dblclick({ position: { x: 480, y: 420 } });
  await expect(other.getByTestId("note-editor")).toHaveAttribute("aria-label", "Row 3, column 1");
  await other.getByTestId("note-editor").fill("Car");
  await cell.press("Enter");
  await cell.press("Enter");
  await other.getByTestId("note-editor").press("Enter");
  const wanted = "Option\tFor\tAgainst\nTrain\t**Calm**, and no traffic on the way there\tSlow\nCar\t\t";
  for (const tab of [page, other]) await expect.poll(async () => (await items(tab, "table"))[0]?.cells).toBe(wanted);

  await page.getByTestId("style-table").click();
  await page.getByTestId("rowBelow").click();
  await page.getByTestId("columnRight").click();
  await expect(page.getByTestId("panel-table")).toContainText("Row 4 of 4");
  await expect(page.getByTestId("panel-table")).toContainText("Column 4 of 4");
  await expect(page.getByTestId("cell-mark")).toBeVisible();
  await shot(page, "table");
  await page.getByTestId("deleteColumn").click();
  await page.getByTestId("deleteRow").click();
  await expect.poll(async () => (await items(other, "table"))[0]?.cells).toBe(wanted);
});

test("0000152 REQ-002 and REQ-003: a task moves over a kanban board", async ({ page }) => {
  await page.goto(`/#kanban-${Date.now()}`);
  await page.getByTestId("tool-templates").click();
  await page.getByTestId("template-kanban").click();
  await expect.poll(async () => (await items(page, "card")).length).toBe(3);
  await shot(page, "kanban");
  const place = async (at: (box: { x: number; y: number; w: number; h: number }) => [number, number], kind: string, text: RegExp) => {
    const found = (await items(page, kind)).find((item) => text.test(String(item.text))) as unknown as { x: number; y: number; w: number; h: number };
    const camera = await page.evaluate(() => (window as unknown as { __board: { camera: () => { x: number; y: number; zoom: number } } }).__board.camera());
    const [x, y] = at(found);
    return { x: (x - camera.x) * camera.zoom, y: (y - camera.y) * camera.zoom };
  };
  const from = await place((box) => [box.x + 60, box.y + 30], "card", /Write/);
  const to = await place((box) => [box.x + 100, box.y + 300], "frame", /^Review$/);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await items(page, "card")).find((item) => String(item.text).startsWith("Write"))?.status).toBe("review");

  await page.getByTestId("style-task").click();
  await page.getByTestId("task-person").fill("Ada Lovelace");
  await page.getByTestId("task-person").press("Enter");
  await page.getByTestId("task-due").fill("2020-02-03");
  await page.getByTestId("status-blocked").click();
  await expect.poll(async () => (await items(page, "card")).find((item) => String(item.text).startsWith("Write"))).toMatchObject({ status: "blocked", person: "Ada Lovelace", due: "2020-02-03" });
  await shot(page, "task");
});
