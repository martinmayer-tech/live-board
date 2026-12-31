import { expect, test } from "./boards.ts";

type Hook = { __board: { listItems: () => { kind: string; text?: string }[] } };

test.describe("req-002-diagram-page: people draw a flowchart from text", () => {
  test("AC-3: a flowchart from the dialog and one from the clipboard land on the board", async ({ browser }) => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/#e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`);
    await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
    const words = () => page.evaluate(() => (window as unknown as Hook).__board.listItems().flatMap((item) => (item.kind === "shape" ? [item.text] : [])).sort());

    await page.getByTestId("tool-templates").click();
    await page.getByTestId("diagram-open").click();
    await page.getByTestId("diagram-text").fill("flowchart LR\n  a[Ask] --> b{Agree?}\n  b -->|Yes| c[Build]");
    await expect(page.getByRole("img", { name: "A flowchart with 3 boxes" })).toBeVisible();
    await page.getByTestId("diagram-add").click();
    await expect.poll(words).toEqual(["Agree?", "Ask", "Build"]);

    await page.getByTestId("board-canvas").focus();
    await page.evaluate(() => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", "graph TD\n  x[Pasted] --> y[Too]");
      document.activeElement?.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    });
    await expect.poll(words).toEqual(["Agree?", "Ask", "Build", "Pasted", "Too"]);
  });
});
