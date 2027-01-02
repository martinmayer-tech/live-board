import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { boardId, signedInPage, signIn, user } from "./sign-in.ts";
import { expect, test } from "../e2e/boards.ts";

async function faults(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html.slice(0, 200)}`));
}
const shot = async (page: Page, name: string) => void (process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true })));
const named = async (page: Page, title: string) => {
  await page.getByTestId("board-title").fill(title);
  await page.getByTestId("board-title").press("Enter");
};
const card = (page: Page, title: string) => page.getByRole("listitem").filter({ has: page.getByTestId("board-card"), hasText: title });

test("0000163 REQ-001: a person makes a space, and another one joins it, opens its board, and leaves", async ({ browser }) => {
  const title = boardId("roadmap");
  const owner = await signedInPage(await browser.newContext(), boardId("space"), user(13));
  await owner.getByTestId("home-link").click();
  await owner.getByTestId("space-new").click();
  await owner.getByTestId("space-name").fill("Product team");
  await owner.getByTestId("space-name").press("Enter");
  await expect(owner.getByTestId("view-space")).toHaveAttribute("aria-pressed", "true");

  // AC-1: a board that starts here belongs to the space.
  await owner.getByTestId("space-board").click();
  await expect(owner.getByTestId("board-canvas")).toBeVisible();
  await named(owner, title);
  await owner.getByTestId("board-canvas").dblclick({ position: { x: 600, y: 420 } });
  await owner.getByTestId("note-editor").fill("Ship the marmalade");
  await owner.getByTestId("note-editor").press("Enter");
  // AC-4: the space keeps a template for everyone in it.
  await owner.getByTestId("share").click();
  await owner.getByTestId("keep-template").click();
  await owner.getByTestId("template-name").fill("Team start");
  await owner.getByTestId("template-for").selectOption({ label: "Everyone in Product team" });
  await owner.getByTestId("template-keep").click();
  await expect(owner.getByRole("alert")).toContainText("under From Product team");

  await owner.getByTestId("home-link").click();
  await owner.getByTestId("view-space").click();
  await expect(card(owner, title)).toBeVisible();
  await owner.getByTestId("space-more").click();
  await owner.getByTestId("space-invite").click();
  const link = (await owner.getByTestId("space-link").locator("code").textContent()) ?? "";
  expect(await faults(owner)).toEqual([]);
  await shot(owner, "space");

  // AC-2: the link brings another person into the space, and so onto its boards.
  const member = await signIn(await browser.newContext(), link, user(14));
  await expect(member.getByTestId("view-space")).toHaveAttribute("aria-pressed", "true");
  await expect(member.getByTestId("own-template")).toBeEnabled();
  await expect(card(member, title)).toContainText("Can edit");
  await expect(card(member, title).getByTestId("board-remove")).toHaveCount(0);
  await card(member, title).getByTestId("board-card").click();
  await expect(member.getByTestId("tool-note")).toBeVisible();

  // AC-3: the board closes for a person who leaves the space.
  const other = await signIn(member.context(), "", user(14));
  await other.getByTestId("view-space").click();
  await other.getByTestId("space-more").click();
  await other.getByTestId("space-leave").click();
  await other.getByTestId("space-sure").click();
  await expect(other.getByTestId("view-space")).toHaveCount(0);
  await expect(member.getByTestId("refused-page")).toBeVisible({ timeout: 10_000 });

  await owner.getByTestId("space-delete").click();
  await owner.getByTestId("space-sure").click();
  await expect(owner.getByTestId("view-space")).toHaveCount(0);
  await expect(card(owner, title)).toBeVisible();
});

test("0000163 REQ-002 to REQ-004: stars, pictures, the bin, and a search inside the boards", async ({ browser }) => {
  const [first, second] = [boardId("aardvark"), boardId("zebra")];
  const word = `quince${Date.now().toString(36)}`;
  const page = await signedInPage(await browser.newContext(), first, user(11));
  await named(page, first);
  await page.getByTestId("board-canvas").dblclick({ position: { x: 600, y: 420 } });
  await page.getByTestId("note-editor").fill(`Buy ${word} jam`);
  await page.getByTestId("note-editor").press("Enter");
  await page.goto(`/#${second}`);
  await expect(page.getByTestId("board-title")).toHaveValue("");
  await named(page, second);
  await page.getByTestId("home-link").click();

  // REQ-002: the order is the person's choice, and a star goes before it.
  const order = async () => (await page.getByTestId("board-card").locator("strong").allTextContents()).filter((title) => [first, second].includes(title));
  await page.getByTestId("board-order").selectOption("name");
  await expect.poll(order).toEqual([first, second]);
  await card(page, second).getByTestId("board-star").click();
  await expect.poll(order).toEqual([second, first]);
  await page.reload();
  await expect.poll(order).toEqual([second, first]);
  await expect(card(page, first).locator("svg.board-sketch rect")).toHaveCount(1);
  await page.getByTestId("view-starred").click();
  await expect.poll(order).toEqual([second]);
  await page.getByTestId("view-all").click();
  expect(await faults(page)).toEqual([]);
  await shot(page, "shelf");

  // REQ-004: the search goes to the object.
  await page.getByRole("searchbox", { name: "Search your boards" }).fill(word);
  await expect(page.getByTestId("found-place")).toContainText(`Buy ${word} jam`, { timeout: 10_000 });
  expect(await faults(page)).toEqual([]);
  await shot(page, "found");
  await page.getByTestId("found-place").click();
  await expect(page.getByTestId("selection-status")).toContainText(word);

  // REQ-003: a deleted board comes back from the bin with what was on it.
  await page.getByTestId("home-link").click();
  await card(page, first).getByTestId("board-remove").click();
  await page.getByTestId("board-remove-yes").click();
  await expect(card(page, first)).toHaveCount(0);
  await page.getByTestId("view-bin").click();
  await expect(page.getByTestId("bin")).toContainText("in 30 days");
  expect(await faults(page)).toEqual([]);
  await shot(page, "bin");
  await page.getByRole("button", { name: `Bring back ${first}` }).click();
  await card(page, first).getByTestId("board-card").click();
  await expect(page.getByTestId("board-title")).toHaveValue(first);
});
