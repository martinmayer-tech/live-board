import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./boards.ts";

type Item = { id: string; kind: string; shape?: string; x: number; y: number; w: number; h: number; text?: string; bends?: string; hops?: string; jumps?: boolean; lanes?: string; laneWay?: string; layer?: string; from?: string; to?: string };
type Hook = { __board: { listItems: () => Item[]; camera: () => { x: number; y: number; zoom: number } } };
const items = (page: Page) => page.evaluate(() => (window as unknown as Hook).__board.listItems());
const shot = (page: Page, name: string) => (process.env["SHOTS"] ? page.screenshot({ path: `${process.env["SHOTS"]}/${name}.png` }) : undefined);

async function openBoard(page: Page): Promise<void> {
  await page.goto(`/#pro-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
}

/** A place on the board as a place on the screen. */
async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = (await page.getByTestId("board-canvas").boundingBox())!;
  const camera = await page.evaluate(() => (window as unknown as Hook).__board.camera());
  return [box.x + (x - camera.x) * camera.zoom, box.y + (y - camera.y) * camera.zoom];
}

const open = (page: Page, name: string, text: string) => page.locator('input[type="file"]').first().setInputFiles({ name, mimeType: "", buffer: Buffer.from(text) });
const box = (id: string, value: string, x: number, y: number, style = "", parent = "1") => `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="${parent}"><mxGeometry x="${x}" y="${y}" width="120" height="60" as="geometry"/></mxCell>`;
const edge = (id: string, from: string, to: string, style = "") => `<mxCell id="${id}" style="${style}" edge="1" parent="1" source="${from}" target="${to}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
const drawing = (cells: string) => `<mxfile><diagram name="Crossing"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`;
const CROSSING = drawing([box("w", "West", 0, 120), box("e", "East", 480, 120), box("n", "North", 240, 0), box("s", "South", 240, 240), edge("we", "w", "e"), edge("ns", "n", "s")].join(""));

test.describe("diagrams in depth (ADR-0151)", () => {
  test("REQ-001 and REQ-003: a draw.io file opens, and a person bends a line of it and lets it jump", async ({ page }) => {
    await openBoard(page);
    await open(page, "crossing.drawio", CROSSING);
    await expect.poll(async () => (await items(page)).map((item) => item.kind).sort()).toEqual(["connector", "connector", "frame", "shape", "shape", "shape", "shape"]);
    await page.keyboard.press("Escape");
    const line = async () => (await items(page)).find((item) => item.kind === "connector" && item.from === west) as Item;
    const west = (await items(page)).find((item) => item.text === "West")!.id;
    const { x, y, w } = await line();
    await page.mouse.click(...(await at(page, x + w / 4, y)));
    await page.getByTestId("style-ends").click();
    await page.getByTestId("jumps").click();
    await expect.poll(async () => (await line()).hops).toMatch(/^-?\d+,-?\d+$/);
    await shot(page, "pro-jump");
    await page.keyboard.press("Escape");

    await page.mouse.click(...(await at(page, x + w / 4, y)));
    await expect(page.getByTestId("bend-new")).toHaveCount(1);
    const from = await at(page, x + w / 2, y);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] + 30, from[1] + 30, { steps: 4 });
    await page.mouse.move(from[0] + 60, from[1] + 60, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => (await line()).bends).toMatch(/^-?\d+,-?\d+$/);
    await expect(page.getByTestId("bend")).toHaveCount(1);
    await expect(page.getByTestId("bend-new")).toHaveCount(2);
    await shot(page, "pro-bend");
    await page.getByTestId("bend").dblclick();
    await expect.poll(async () => (await line()).bends).toBe("");
    // The double click opens no words of the line.
    await expect(page.locator("textarea")).toHaveCount(0);
  });

  test("REQ-002: a frame gets lanes, and everyone sees a hidden layer vanish", async ({ page, browser }) => {
    await openBoard(page);
    await open(page, "lanes.drawio", drawing(`<mxCell id="f" value="Sales" style="swimlane;horizontal=0" vertex="1" parent="1"><mxGeometry width="600" height="300" as="geometry"/></mxCell>${box("a", "Order", 80, 120, "", "f")}`));
    await expect.poll(async () => (await items(page)).length).toBe(3);
    await page.keyboard.press("Escape");
    const lane = async () => (await items(page)).find((item) => item.kind === "frame" && item.lanes !== "" && item.lanes !== undefined) as Item;
    const { x, y } = await lane();
    await page.mouse.click(...(await at(page, x + 16, y + 20)));
    await page.getByTestId("style-lanes").click();
    await page.getByTestId("lane-add").click();
    await page.getByTestId("lane-name").nth(1).fill("Warehouse");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await lane()).lanes).toBe("Sales\nWarehouse");
    await shot(page, "pro-lanes");
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      expect((await new AxeBuilder({ page }).include(".lanes-panel").analyze()).violations).toEqual([]);
    }
    await page.emulateMedia({ colorScheme: "light" });
    await page.getByTestId("lanes-down").click();
    await expect.poll(async () => (await lane()).laneWay).toBe("columns");
    await page.keyboard.press("Escape");

    const order = (await items(page)).find((item) => item.text === "Order")!;
    await page.mouse.click(...(await at(page, order.x + 60, order.y + 10)));
    await page.getByTestId("layers").click();
    const panel = page.getByTestId("layers-panel");
    await panel.getByTestId("layer-new").fill("Details");
    await panel.getByTestId("layer-add").click();
    await panel.getByTestId("layer-take").click();
    await expect.poll(async () => (await items(page)).filter((item) => item.layer).length).toBe(1);
    await shot(page, "pro-layers");
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      expect((await new AxeBuilder({ page }).include(".layers-panel").analyze()).violations).toEqual([]);
    }
    const other = await (await browser.newContext()).newPage();
    await other.goto(page.url());
    await expect(other.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => (await items(other)).length).toBe(3);
    await panel.getByTestId("layer-hide").click();
    await other.getByTestId("layers").click();
    await expect(other.getByTestId("layer-hide")).toHaveAttribute("aria-pressed", "true");
    await shot(other, "pro-layer-hidden");
  });

  test("REQ-003: text in each language draws, and a file with an error says why", async ({ page }) => {
    await openBoard(page);
    await page.getByTestId("tool-templates").click();
    await page.getByTestId("diagram-open").click();
    await page.getByTestId("diagram-examples").getByText("Classes").click();
    await expect(page.getByRole("img", { name: /^A diagram with 4 boxes/ })).toBeVisible();
    await shot(page, "pro-dialog");
    await page.getByTestId("diagram-add").click();
    await expect.poll(async () => (await items(page)).filter((item) => item.shape === "classBox").length).toBe(4);
    await shot(page, "pro-classes");
    await open(page, "broken.puml", "@startuml\n???\n@enduml");
    await expect(page.getByText("broken.puml didn't open: line 2 is not a message.")).toBeVisible();
    expect(await items(page)).toHaveLength(7);
    await open(page, "talk.puml", "@startuml\nAda -> Bob : hello\n@enduml");
    await expect.poll(async () => (await items(page)).filter((item) => item.text === "Ada" || item.text === "Bob").length).toBe(2);
  });
});
