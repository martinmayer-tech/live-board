import type { Page } from "@playwright/test";
import { boardId, inviteFrom, signedInPage, signIn, user } from "./sign-in.ts";
import { expect, hearing, joinVoice, people, stats, test } from "./voice.ts";

/** The note texts of a page. The board draws on a canvas, so the test hook reads them. */
function notesOn(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const hook = (window as unknown as { __board?: { listNotes: () => { text: string }[] } }).__board;
    return hook?.listNotes().map((note) => note.text) ?? [];
  });
}

test("0000139 REQ-001 AC-1 and REQ-002 AC-2: a member turns into a viewer, and finds the board on the home page", async ({ browser }) => {
  const board = boardId("roles");
  const owner = await signedInPage(await browser.newContext(), board, user(10));
  await owner.getByTestId("board-title").fill("Shared plan");
  await owner.getByTestId("board-title").press("Enter");
  const link = await inviteFrom(owner);
  const member = await signedInPage(await browser.newContext(), link, user(12));
  await expect(member.getByTestId("tool-note")).toBeVisible();

  // 0000151 REQ-003 AC-1 and AC-2: a new note names its writer, who takes the name off.
  await owner.getByTestId("board-canvas").dblclick({ position: { x: 600, y: 520 } });
  await owner.getByTestId("note-editor").fill("signed");
  await owner.getByTestId("note-editor").press("Enter");
  await expect(owner.getByTestId("selection-status")).toHaveText(/^Sticky note: signed\. Written by \w+ Tester$/);
  await owner.getByTestId("style-note").click();
  await owner.getByTestId("unsign").click();
  await expect(owner.getByTestId("selection-status")).toHaveText("Sticky note: signed");
  await owner.keyboard.press("Escape");

  const row = owner.getByTestId("members-panel").getByRole("listitem").nth(1);
  if (!(await owner.getByTestId("members-panel").isVisible())) await owner.getByTestId("members-toggle").click();
  // The panel opened before the person joined, so it opens again for the new list.
  await owner.getByTestId("members-toggle").click();
  await owner.getByTestId("members-toggle").click();
  await row.getByRole("combobox").selectOption("viewer");
  await expect(member.getByTestId("view-only")).toBeVisible({ timeout: 10_000 });
  await expect(member.getByTestId("tool-note")).toHaveCount(0);

  await member.getByTestId("home-link").click();
  const card = member.getByTestId("board-card").filter({ hasText: "Shared plan" });
  await expect(card).toContainText("View only");
  await card.click();
  await expect(member.getByTestId("view-only")).toBeVisible({ timeout: 10_000 });
  await row.getByRole("combobox").selectOption("member");
  await expect(member.getByTestId("tool-note")).toBeVisible({ timeout: 10_000 });

  // 0000150 REQ-002 AC-3: the owner hands the board on, and keeps a page that can edit.
  await row.getByRole("button", { name: /the owner$/ }).click();
  await owner.getByTestId("hand-over").getByRole("button", { name: /^Make/ }).click();
  await expect(owner.getByTestId("hand-over")).toHaveCount(0);
  await expect(owner.getByRole("button", { name: "Create invite link" })).toHaveCount(0);
  await expect(owner.getByTestId("tool-note")).toBeVisible();
  await member.getByTestId("members-toggle").click();
  await expect(member.getByRole("button", { name: "Create invite link" })).toBeVisible();
});

test("0000143 REQ-001 AC-1 and AC-2: a member leaves a board, and the owner deletes it for everyone", async ({ browser }) => {
  const board = boardId("care");
  const owner = await signedInPage(await browser.newContext(), board, user(10));
  await owner.getByTestId("board-title").fill(board);
  await owner.getByTestId("board-title").press("Enter");
  const link = await inviteFrom(owner);
  const member = await signedInPage(await browser.newContext(), link, user(12));
  await expect(member.getByTestId("tool-note")).toBeVisible();
  await member.getByTestId("home-link").click();
  const row = (page: Page) => page.getByRole("listitem").filter({ hasText: board });
  await row(member).getByTitle("Leave").click();
  await member.getByTestId("board-remove-yes").click();
  await expect(row(member)).toHaveCount(0);
  await member.goto(`/#${board}`);
  await expect(member.getByText("You are not a member of this board.")).toBeVisible({ timeout: 10_000 });

  await owner.getByTestId("home-link").click();
  await row(owner).getByTitle("Delete").click();
  await owner.getByTestId("board-remove-yes").click();
  await expect(row(owner)).toHaveCount(0);
  await owner.goto(`/#${board}`);
  await expect(owner.getByText("You are not a member of this board.")).toBeVisible({ timeout: 10_000 });
});

test("req-004-member-page AC-1 to AC-3: an invite lets one person in, and a removal puts them out of the board and its voice", async ({ browser }) => {
  const board = boardId("members");
  const owner = await signedInPage(await browser.newContext(), board, user(10));
  await owner.getByTestId("board-canvas").dblclick({ position: { x: 300, y: 200 } });
  await owner.getByTestId("note-editor").fill("for members only");
  await owner.getByTestId("note-editor").press("Enter");

  // A stranger who knows the name sees a reason and no board.
  const strangers = await browser.newContext();
  const stranger = await signIn(strangers, board, user(11));
  await expect(stranger.getByTestId("refused-page")).toContainText("You are not a member of this board");
  await expect(stranger.getByTestId("board-canvas")).toHaveCount(0);

  // The link goes through the sign-in redirect, and its code leaves the address.
  const link = await inviteFrom(owner);
  expect(new URL(link).hash).toContain(`#${board}?invite=`);
  const members = await browser.newContext();
  const member = await signedInPage(members, link, user(12));
  await expect(member).toHaveURL(new RegExp(`#${board}$`));
  await expect.poll(() => notesOn(member)).toEqual(["for members only"]);

  // The link worked once, so the stranger can't use it. Only the fragment changes, so the open page tries it at once.
  await stranger.goto(link);
  await expect(stranger.getByTestId("refused-page")).toContainText("This invite link was used");

  // Both talk, so the removal has a voice to end (0000121 REQ-001 AC-2).
  await joinVoice(owner);
  await joinVoice(member);
  await expect.poll(() => hearing(owner), { timeout: 10_000 }).toHaveLength(1);

  await owner.getByTestId("members-toggle").click();
  const panel = owner.getByTestId("members-panel");
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  await expect(panel.getByRole("listitem").first()).toContainText("Frances Tester (owner)");
  await panel.getByRole("button", { name: "Remove" }).click();
  await expect(panel.getByRole("listitem")).toHaveCount(1);
  await expect(member.getByTestId("refused-page")).toContainText("You are not a member of this board");
  await expect(member.getByTestId("board-canvas")).toHaveCount(0);
  await expect(owner.getByTestId("board-canvas")).toBeVisible();
  await expect.poll(async () => (await stats(owner)).length, { timeout: 5000 }).toBe(0);
  await expect.poll(() => people(owner)).toEqual(["Frances Tester"]);

  // The way on is a board of their own. An open member panel follows them there as its owner.
  await member.getByTestId("members-toggle").click();
  await expect(member.getByTestId("members-panel")).toContainText("You are not a member of this board");
  await member.getByTestId("new-board").click();
  await expect(member).toHaveURL(/#board-[0-9a-f]{16}$/);
  await expect(member.getByTestId("board-canvas")).toBeVisible();
  await expect(member.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  await expect(member.getByTestId("members-panel").getByRole("button", { name: "Create invite link" })).toBeVisible();
  await expect(member.getByTestId("members-panel").getByRole("alert")).toHaveCount(0);
});
