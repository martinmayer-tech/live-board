import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { boardId, inviteFrom, signedInPage, user } from "./sign-in.ts";
import { expect, test } from "../e2e/boards.ts";

/** The rules of WCAG 2.2, levels A and AA, that a machine can check. */
async function faults(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html.slice(0, 200)}`));
}

test("0000153 REQ-001 to REQ-003: a person names another, who finds the comment from the home page", async ({ browser }) => {
  const board = boardId("mention");
  const owner = await signedInPage(await browser.newContext(), board, user(10));
  await owner.getByTestId("board-title").fill("Launch plan");
  await owner.getByTestId("board-title").press("Enter");
  const member = await signedInPage(await browser.newContext(), await inviteFrom(owner), user(12));
  const name = (await member.getByTestId("user-name").textContent()) ?? "";
  await member.getByTestId("home-link").click();
  await expect(member.getByTestId("home")).toBeVisible();
  await expect(member.getByTestId("news")).toHaveCount(0);

  await owner.getByTestId("board-canvas").click({ position: { x: 900, y: 200 } });
  await owner.keyboard.press("c");
  await owner.getByTestId("board-canvas").click({ position: { x: 640, y: 360 } });
  const field = owner.getByTestId("comment-text");
  await field.pressSequentially(`Can you check this, @${name.slice(0, 3).toLowerCase()}`);
  await expect(owner.getByTestId("mention-list").getByRole("option")).toHaveText([new RegExp(name)]);
  expect(await faults(owner)).toEqual([]);
  if (process.env.SHOTS) await owner.screenshot({ path: `${process.env.SHOTS}/mention-list.png` });
  await field.press("Enter");
  await expect(field).toHaveValue(`Can you check this, @${name} `);
  await field.pressSequentially("today?");
  await field.press("Enter");
  await expect(owner.getByTestId("mention")).toHaveText(`@${name}`);

  // The page asks again when it shows again.
  await expect(async () => {
    await member.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(member.getByTestId("notice")).toHaveCount(1, { timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await expect(member.getByTestId("notice")).toContainText("Frances Tester named you on Launch plan");
  expect(await faults(member)).toEqual([]);
  if (process.env.SHOTS) await member.screenshot({ path: `${process.env.SHOTS}/news.png` });
  await member.getByTestId("notice").click();
  await expect(member.getByTestId("thread")).toContainText("Can you check this");
  expect(await faults(member)).toEqual([]);
  if (process.env.SHOTS) await member.screenshot({ path: `${process.env.SHOTS}/named.png` });

  // The answer marks the pin of the first person, who closed the thread.
  await owner.getByTestId("comment-text").press("Escape");
  await member.getByTestId("comment-text").fill("Done.");
  await member.getByTestId("comment-text").press("Enter");
  await expect(owner.getByTestId("comments-toggle")).toHaveAccessibleName("Comments, 1 open, 1 new for you");
  await owner.getByTestId("pin").click();
  await expect(owner.getByTestId("comments-toggle")).toHaveAccessibleName("Comments, 1 open");

  // An opened thread is no longer new.
  await member.waitForTimeout(2000);
  await member.getByTestId("home-link").click();
  await expect(member.getByTestId("board-card").first()).toBeVisible();
  await expect(member.getByTestId("news")).toHaveCount(0);
});
