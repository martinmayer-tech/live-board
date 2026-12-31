import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

interface Item {
  id: string;
  kind: string;
  text: string;
  colour: string;
  x: number;
  y: number;
}
interface Hook {
  listItems: () => Item[];
}
const items = async (page: Page, kind: string) => (await page.evaluate(() => (window as unknown as { __board?: Hook }).__board?.listItems() ?? [])).filter((item) => item.kind === kind);
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test("0000154 REQ-001 and REQ-002: a mind map grows from the keyboard, and one press lays it out as a diagram", async ({ page }) => {
  await page.goto(`/#map-${Date.now()}`);
  await page.getByTestId("board-canvas").click({ position: { x: 100, y: 650 } });
  await page.keyboard.press("r");
  await page.keyboard.press("Enter");
  const text = page.getByTestId("note-editor");
  await text.fill("Team day");
  await text.press("Tab");
  await text.fill("Place");
  await text.press("Tab");
  await text.fill("By the sea");
  await text.press("Alt+Enter");
  await text.fill("In the city");
  await text.press("Enter");
  await expect(text).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect.poll(async () => (await items(page, "shape")).length).toBe(4);
  const place = (await items(page, "shape")).find((item) => item.text === "Place") as Item;
  const middle = (await items(page, "shape")).find((item) => item.text === "Team day") as Item;
  expect(place.y).toBe(middle.y);
  expect(await items(page, "connector")).toHaveLength(3);

  await page.keyboard.press("Control+a");
  await shot(page, "mind-map");
  await page.getByTestId("style-arrange").click();
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html.slice(0, 200)}`))).toEqual([]);
  await page.getByTestId("lay-down").click();
  const rows = async () => Object.fromEntries((await items(page, "shape")).map((item) => [item.text, item.y]));
  await expect.poll(async () => { const at = await rows(); return [(at["Place"] as number) > (at["Team day"] as number), at["By the sea"] === at["In the city"]]; }).toEqual([true, true]);
  await shot(page, "laid-out");
  await page.getByTestId("lay-map").click();
  await expect.poll(async () => { const at = await rows(); return at["Place"] === at["Team day"]; }).toBe(true);
});

test("0000154 REQ-003: one press sorts notes by colour", async ({ page }) => {
  await page.goto(`/#sort-${Date.now()}`);
  const canvas = page.getByTestId("board-canvas");
  for (const [i, colour] of ["Yellow", "Pink", "Yellow", "Pink"].entries()) {
    await canvas.dblclick({ position: { x: i % 3 ? 640 : 340, y: i < 2 ? 240 : 420 } });
    await page.getByTestId("note-editor").fill(`${colour} ${i}`);
    await page.getByTestId("note-editor").press("Enter");
    await page.getByTestId("style-colour").click();
    await page.getByRole("button", { name: colour, exact: true }).click();
    await canvas.click({ position: { x: 100, y: 650 } });
  }
  await page.keyboard.press("Control+a");
  await page.getByTestId("style-arrange").click();
  await shot(page, "sort-before");
  await page.getByTestId("sort-notes").getByRole("button", { name: "Colour" }).click();
  await expect.poll(async () => {
    const notes = await items(page, "note");
    return new Set(notes.map((note) => `${note.colour} ${note.x}`)).size;
  }).toBe(2);
  await shot(page, "sorted");
});
