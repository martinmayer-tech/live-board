import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "../e2e/boards.ts";
import { openMailbox } from "./mailbox.ts";
import { NEWS_MAIL_PORT } from "./ports.ts";
import { boardId, inviteFrom, signedInPage, signIn, user } from "./sign-in.ts";

async function faults(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html.slice(0, 200)}`));
}
const shot = async (page: Page, name: string) => void (process.env.SHOTS && (await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })));

test("0000164 REQ-001 to REQ-004: a name on a note goes out by mail, and its link opens the note", async ({ browser }) => {
  const mailbox = await openMailbox(NEWS_MAIL_PORT);
  try {
    const owner = await signedInPage(await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] }), boardId("mail"), user(16));
    await owner.getByTestId("board-title").fill("Harbour plan");
    await owner.getByTestId("board-title").press("Enter");
    const member = await signedInPage(await browser.newContext(), await inviteFrom(owner), user(17));
    const name = (await member.getByTestId("user-name").textContent()) ?? "";
    // AC-2 of REQ-001: the page knows the address, because Keycloak checked it.
    await member.getByTestId("home-link").click();
    await expect(member.getByTestId("mail-address")).toHaveText(`to ${user(17).username}@example.test`);
    expect(await faults(member)).toEqual([]);

    await owner.getByTestId("board-canvas").dblclick({ position: { x: 600, y: 420 } });
    const field = owner.getByTestId("note-editor");
    await field.pressSequentially(`Draw the pier, @${name.slice(0, 3)}`);
    await expect(owner.getByTestId("board-names").getByRole("option")).toHaveText([new RegExp(name)]);
    expect(await faults(owner)).toEqual([]);
    await shot(owner, "board-names");
    await field.press("Enter");
    await expect(field).toHaveValue(`Draw the pier, @${name} `);
    await field.press("Enter");

    const mail = await mailbox.mailFor(`${user(17).username}@example.test`, "named you on Harbour plan");
    expect(mail).toContain("Draw the pier");
    const link = /http:\/\/localhost:5174\/#\S+\?at=[\w-]+/.exec(mail)?.[0] ?? "";
    // A new tab signs in first, and then shows the object.
    const tab = await signIn(member.context(), link, user(17));
    await expect(tab.getByTestId("style-bar")).toBeVisible();
    await tab.close();
    await member.goto(link);
    await expect(member.getByTestId("style-bar")).toBeVisible();
    await expect(member).not.toHaveURL(/at=/);
    await expect(member.getByTestId("comments-toggle")).not.toHaveClass(/fresh/);
    await shot(member, "from-mail");

    // REQ-003: both people see the work on the board.
    await member.getByTestId("board-canvas").click({ position: { x: 900, y: 200 } });
    await expect(async () => {
      await member.getByTestId("work-toggle").click();
      await expect(member.getByTestId("work-row").first()).toContainText("Mary Testeradded 1", { timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    expect(await faults(member)).toEqual([]);
    await member.getByTestId("work-row").first().click();
    await expect(member.getByTestId("style-bar")).toBeVisible();
    await shot(member, "work");

    // REQ-004: the link of an object opens it, and says so when the object is gone.
    await owner.getByTestId("board-canvas").click({ position: { x: 900, y: 200 } });
    await owner.getByTestId("board-canvas").click({ position: { x: 600, y: 420 } });
    await owner.getByTestId("copy-place").click();
    await expect(owner.getByTestId("style-bar").getByRole("status")).toHaveText("Link copied");
    expect(await owner.evaluate(() => navigator.clipboard.readText())).toBe(link);
    await owner.getByTestId("note-delete").click();
    await member.goto(link);
    await expect(member.getByTestId("lost-banner")).toBeVisible();
    await member.getByTestId("lost-banner").getByRole("button").click();
    await expect(member.getByTestId("lost-banner")).toHaveCount(0);

    // REQ-002 AC-3: a person follows the board.
    await member.getByTestId("comments-toggle").click();
    await expect(member.getByTestId("work")).toHaveCount(0);
    await member.getByTestId("follow").check();
    await shot(member, "follow");
    await owner.keyboard.press("c");
    await owner.getByTestId("board-canvas").click({ position: { x: 640, y: 360 } });
    await owner.getByTestId("comment-text").fill("The tide table is here");
    await owner.getByTestId("comment-text").press("Enter");
    const second = await mailbox.mailFor(`${user(17).username}@example.test`, "wrote a comment on Harbour plan");

    // REQ-001 AC-2: the link in the mail stops the mails.
    const stop = /http:\/\/127\.0\.0\.1:1235\/api\/v1\/mail\/stop\?code=[\w-]+/.exec(second)?.[0] ?? "";
    const page = await member.context().newPage();
    await page.goto(stop);
    expect(await faults(page)).toEqual([]);
    await page.getByRole("button").click();
    await expect(page.locator("body")).toContainText("You get no more of these mails");
    await member.getByTestId("home-link").click();
    await expect(member.getByTestId("mail-choice")).toHaveValue("never");
  } finally {
    mailbox.close();
  }
});
