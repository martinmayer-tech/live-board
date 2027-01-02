import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "../e2e/boards.ts";
import { boardId, inviteFrom, signedInPage, signIn, user } from "./sign-in.ts";

/** Opens a board with a note on it, and makes a link for everyone. */
async function shared(browser: Browser, role: "member" | "commenter" | "viewer", password?: string) {
  const owner = await signedInPage(await browser.newContext(), boardId("open"), user(10));
  await owner.getByTestId("board-title").fill("Open plan");
  await owner.getByTestId("board-title").press("Enter");
  await owner.getByTestId("members-toggle").click();
  const panel = owner.getByTestId("link-panel");
  await panel.getByLabel("What people with the link can do").selectOption(role);
  if (password) {
    await panel.getByTestId("link-locked").check();
    await panel.getByTestId("link-password").fill(password);
  }
  await panel.getByTestId("save-link").click();
  const link = (await panel.getByTestId("open-link").textContent()) ?? "";
  return { owner, panel, link };
}

async function visit(browser: Browser, link: string, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(link);
  await page.getByTestId("guest-name").fill(name);
  await page.getByTestId("guest-enter").click();
  return page;
}

const axe = async (page: Page) => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(" ")).join(", ")}`);

test("0000159 REQ-001 AC-1, AC-2, AC-4 and REQ-003 AC-3: a guest edits with a name alone, until the owner closes the link", async ({ browser }) => {
  const { owner, panel, link } = await shared(browser, "member");
  expect(await axe(owner)).toEqual([]);
  const guest = await visit(browser, link, "Ann");
  await expect(guest.getByTestId("board-title")).toHaveValue("Open plan");
  await expect(guest.getByTestId("user-name")).toHaveText("Ann (guest)");
  for (const hidden of ["history", "members-toggle", "voice-join"]) await expect(guest.getByTestId(hidden)).toHaveCount(0);
  await guest.getByTestId("board-title").fill("Ann was here");
  await guest.getByTestId("board-title").press("Enter");
  await expect(owner.getByTestId("board-title")).toHaveValue("Ann was here");
  expect(await guest.evaluate(async () => (await indexedDB.databases()).filter(({ name }) => name?.startsWith("board")).length)).toBe(0);

  await guest.reload();
  await expect(guest.getByTestId("tool-note")).toBeVisible();
  await panel.getByLabel("What people with the link can do").selectOption("viewer");
  await panel.getByTestId("save-link").click();
  await expect(guest.getByTestId("view-only")).toHaveText("View only", { timeout: 10_000 });
  await panel.getByTestId("close-link").click();
  await expect(guest.getByText("This board is closed to you")).toBeVisible({ timeout: 10_000 });
  await expect(guest.getByTestId("board-canvas")).toHaveCount(0);
});

test("0000159 REQ-001 AC-3 and REQ-002 AC-2, AC-3: a guest with the password comments, and changes nothing else", async ({ browser }) => {
  const { owner, link } = await shared(browser, "commenter", "ocean");
  const guest = await visit(browser, link, "Ben");
  expect(await axe(guest)).toEqual([]);
  await guest.getByTestId("guest-password").fill("river");
  await guest.getByTestId("guest-enter").click();
  await expect(guest.getByRole("alert")).toHaveText("This password isn't right.");
  await guest.getByTestId("guest-password").fill("ocean");
  await guest.getByTestId("guest-enter").click();
  await expect(guest.getByTestId("view-only")).toHaveText("You can comment");
  await expect(guest.getByTestId("tool-note")).toHaveCount(0);
  await guest.getByTestId("tool-comment").click();
  await guest.getByTestId("board-canvas").click({ position: { x: 500, y: 300 } });
  await guest.keyboard.type("Is this right?");
  await guest.keyboard.press("Enter");
  await expect(guest.getByText("Is this right?")).toBeVisible();
  expect(await axe(guest)).toEqual([]);
  await owner.getByTestId("members-toggle").click();
  await owner.getByTestId("comments-toggle").click();
  await expect(owner.getByText("Is this right?")).toBeVisible();
  await expect(owner.getByText("Ben (guest)").first()).toBeVisible();
});

test("0000159 REQ-001 AC-5: a member who opens the link enters as themselves", async ({ browser }) => {
  const { owner, link } = await shared(browser, "viewer");
  await owner.getByTestId("members-toggle").click();
  const member = await signedInPage(await browser.newContext(), await inviteFrom(owner), user(12));
  await expect(member.getByTestId("tool-note")).toBeVisible();
  const again = await member.context().newPage();
  await again.goto(link);
  await again.getByTestId("sign-in").click();
  await expect(again.getByTestId("tool-note")).toBeVisible({ timeout: 15_000 });
  expect(again.url()).not.toContain("link=");
  await expect(again.getByTestId("user-name")).not.toContainText("guest");

  const stranger = await signIn(await browser.newContext(), link, user(11));
  await expect(stranger.getByTestId("user-name")).toContainText("(guest)", { timeout: 15_000 });
  await expect(stranger.getByTestId("view-only")).toBeVisible();
});
