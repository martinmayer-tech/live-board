import { expect, test } from "./boards.ts";

type Hook = { __board: { listItems: () => { kind: string; x: number }[]; camera: () => { x: number; y: number; zoom: number } } };

test.describe("req-001-gestures: fingers move the board", () => {
  test("AC-2: two fingers on a touch screen move and zoom the board, and take back the first press", async ({ browser }) => {
    const page = await (await browser.newContext({ hasTouch: true })).newPage();
    await page.goto(`/#e2e-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`);
    await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
    const camera = () => page.evaluate(() => (window as unknown as Hook).__board.camera());
    const items = () => page.evaluate(() => (window as unknown as Hook).__board.listItems());
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...points: [number, number][]) =>
      client.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });

    await page.getByTestId("tool-pen").click();
    await touch("touchStart", [500, 300]);
    await touch("touchMove", [520, 300]);
    await touch("touchStart", [520, 300], [620, 300]);
    await touch("touchMove", [470, 300], [670, 300]);
    await touch("touchEnd");
    await expect.poll(async () => (await camera()).zoom).toBeCloseTo(2, 1);
    expect(await items()).toEqual([]);

    // One finger draws, as before.
    await touch("touchStart", [500, 300]);
    await touch("touchMove", [560, 340]);
    await touch("touchEnd");
    await expect.poll(async () => (await items()).map((item) => item.kind)).toEqual(["ink"]);

    const before = await camera();
    await page.getByTestId("board-canvas").hover();
    await page.mouse.wheel(30, 20);
    await expect.poll(async () => (await camera()).x - before.x).toBeCloseTo(30 / before.zoom, 1);
    expect((await camera()).zoom).toBe(before.zoom);
  });
});
