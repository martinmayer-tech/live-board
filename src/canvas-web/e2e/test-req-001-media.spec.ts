import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./boards.ts";
import { boardId, BUILT_URL, watchPolicy } from "./built-page.ts";

interface Item { id: string; kind: string; title?: string; site?: string; cover?: string; w: number; h: number; x: number; y: number; name?: string; seconds?: number; type?: string; crop?: string; corners?: string; alt?: string }
const list = (page: Page) => page.evaluate(() => (window as unknown as { __board: { listItems: () => unknown[] } }).__board.listItems()) as Promise<Item[]>;
const shot = (page: Page, name: string) => (process.env["SHOTS"] ? page.screenshot({ path: `${process.env["SHOTS"]}/${name}.png` }) : undefined);
const faults = async (page: Page) => (await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;

async function openBoard(browser: Browser, id: string, origin = ""): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${origin}/#${id}`);
  await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
  return page;
}

/** A PDF file with one line of words on each page. */
function pdfFile(pages: number): Buffer {
  const kids = Array.from({ length: pages }, (_, i) => `${4 + 2 * i} 0 R`).join(" ");
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (let i = 0; i < pages; i++) {
    const drawing = `BT /F1 60 Tf 60 600 Td (Page ${i + 1}) Tj ET 0.2 0.4 0.9 rg 60 200 ${100 + 60 * i} 200 re f`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`, `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`);
  }
  let text = "%PDF-1.4\n";
  const places = objects.map((object, i) => {
    const at = text.length;
    text += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, "0")} 00000 n \n`;
  });
  return Buffer.from(`${text}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.join("")}trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${text.length}\n%%EOF\n`);
}

/** One second of a tone. */
function wavFile(): Buffer {
  const rate = 8000;
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + rate, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write("data", 36);
  head.writeUInt32LE(rate, 40);
  return Buffer.concat([head, Buffer.from(Array.from({ length: rate }, (_, i) => 128 + Math.round(60 * Math.sin(i / 3))))]);
}

/** A short video that the browser itself records from a drawing. */
const videoFile = async (page: Page): Promise<Buffer> =>
  Buffer.from(await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 180 });
    const brush = canvas.getContext("2d") as CanvasRenderingContext2D;
    const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: "video/webm" });
    const parts: Blob[] = [];
    recorder.ondataavailable = ({ data }) => void parts.push(data);
    const ended = new Promise((resolve) => (recorder.onstop = resolve));
    recorder.start();
    for (let i = 0; i < 24; i++) {
      brush.fillStyle = "#2f5bd3";
      brush.fillRect(0, 0, 320, 180);
      brush.fillStyle = "#ffd60a";
      brush.fillRect(i * 10, 60, 60, 60);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    recorder.stop();
    await ended;
    return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
  }));

test.describe("web pages, videos, sounds, PDF pages, and crops (ADR-0153)", () => {
  test("REQ-001: an address becomes a card, and a known site plays beside the board after a press", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    const asked: string[] = [];
    await page.route("**/previews", (route) => route.request().method() !== "POST" ? route.continue() : route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": new URL(page.url()).origin }, json: { title: "How a board grows", about: "A talk about shared boards, and about the people who use them each day.", site: "YouTube", cover: "" } }));
    await page.route("https://www.youtube-nocookie.com/**", (route) => {
      asked.push(route.request().url());
      return route.fulfill({ contentType: "text/html", body: "<title>Player</title><p>Plays here</p>" });
    });
    await page.getByTestId("tool-picture").click();
    await shot(page, "media-add");
    expect(await faults(page)).toEqual([]);
    await page.getByTestId("add-web").click();
    await page.getByTestId("web-address").fill("not an address");
    await page.getByTestId("web-add").click();
    await expect(page.getByRole("alert")).toContainText("no web address");
    await page.getByTestId("web-address").fill("youtu.be/dQw4w9WgXcQ");
    await page.getByTestId("web-add").click();
    await expect.poll(() => list(page)).toMatchObject([{ kind: "web", title: "How a board grows", site: "YouTube" }]);
    await expect(page.getByTestId("selection-status")).toHaveText("Web page: How a board grows. youtu.be");
    expect(asked).toEqual([]);
    await shot(page, "media-web-card");
    await page.getByTestId("play-media").click();
    await expect(page.frameLocator("[data-testid=media-frame]").getByText("Plays here")).toBeVisible();
    expect(asked).toEqual(["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"]);
    expect(await faults(page)).toEqual([]);
    await page.getByTestId("media-close").click();
    await expect(page.getByTestId("media-panel")).toBeHidden();
  });

  test("REQ-002: a dropped video and a sound play for everyone on the board", async ({ browser }) => {
    test.slow();
    const id = boardId();
    const page = await openBoard(browser, id);
    await page.getByTestId("picture-file").setInputFiles([{ name: "moving.webm", mimeType: "video/webm", buffer: await videoFile(page) }, { name: "tone.wav", mimeType: "audio/wav", buffer: wavFile() }]);
    await expect.poll(async () => (await list(page)).length, { timeout: 20_000 }).toBe(2);
    const [video, sound] = await list(page);
    expect(video).toMatchObject({ kind: "media", type: "video", name: "moving.webm" });
    expect(video?.seconds).toBeGreaterThan(0.5);
    expect(video?.cover).toHaveLength(43);
    expect(sound).toMatchObject({ type: "sound", name: "tone.wav", seconds: 1 });
    await shot(page, "media-files");
    const other = await openBoard(browser, id);
    await expect.poll(async () => (await list(other)).length).toBe(2);
    await other.getByTestId("board-canvas").focus();
    await other.keyboard.press("Enter");
    await other.keyboard.press("Enter");
    await expect(other.getByTestId("media-play")).toBeVisible();
    await expect.poll(() => other.getByTestId("media-play").evaluate((player: HTMLMediaElement) => player.currentTime > 0 || player.ended)).toBe(true);
    await shot(other, "media-plays");
    expect(await faults(other)).toEqual([]);
  });

  test("REQ-002 AC-3: a person records a voice note", async ({ playwright }) => {
    const executablePath = process.env["PW_CHROMIUM"];
    const browser = await playwright.chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], ...(executablePath ? { executablePath } : {}) });
    try {
      const page = await openBoard(browser, boardId(), "http://127.0.0.1:5173");
      await page.getByTestId("tool-picture").click();
      await page.getByTestId("add-voice").click();
      await expect(page.getByTestId("voice-recorder")).toContainText("Recording your voice");
      await page.waitForTimeout(1200);
      await shot(page, "media-voice");
      await page.getByTestId("voice-finish").click();
      await expect.poll(async () => (await list(page))[0], { timeout: 15_000 }).toMatchObject({ kind: "media", type: "sound", name: "Voice note" });
      expect((await list(page))[0]?.seconds).toBeGreaterThan(0.5);
    } finally {
      await browser.close();
    }
  });

  test("REQ-003: a person picks pages of a PDF file, and crops one to a circle and back", async ({ browser }) => {
    const page = await openBoard(browser, boardId());
    await page.getByTestId("picture-file").setInputFiles({ name: "report.pdf", mimeType: "application/pdf", buffer: pdfFile(3) });
    await expect(page.getByTestId("pdf-status")).toHaveText("3 of 3 pages");
    await expect(page.getByTestId("pdf-page").locator("img")).toHaveCount(3);
    await page.getByTestId("pdf-page").nth(1).click();
    await expect(page.getByTestId("pdf-range")).toHaveValue("1, 3");
    await shot(page, "media-pdf");
    expect(await faults(page)).toEqual([]);
    await page.getByTestId("pdf-add").click();
    await expect.poll(() => list(page), { timeout: 15_000 }).toMatchObject([{ kind: "image", alt: "report.pdf, page 1" }, { kind: "image", alt: "report.pdf, page 3" }]);
    await page.getByTestId("board-canvas").focus();
    await page.keyboard.press("Enter");
    await shot(page, "media-pages");
    const [before] = await list(page);
    await page.getByTestId("crop").click();
    await page.getByTestId("ratio-1:1").click();
    await page.getByTestId("crop-part").press("ArrowUp");
    const handle = await page.getByTestId("crop-se").boundingBox();
    if (!handle) throw new Error("no handle");
    await page.mouse.move(handle.x + 12, handle.y + 12);
    await page.mouse.down();
    await page.mouse.move(handle.x - 50, handle.y - 50);
    await page.mouse.up();
    await page.getByTestId("corners-round").click();
    await shot(page, "media-crop");
    expect(await faults(page)).toEqual([]);
    await page.getByTestId("crop-done").click();
    const after = async () => (await list(page)).find(({ id }) => id === before?.id);
    await expect.poll(after).toMatchObject({ corners: "round" });
    const cropped = await after();
    expect(cropped?.crop).not.toBe("");
    expect(cropped?.w).toBeCloseTo(cropped?.h ?? 0, 0);
    expect(cropped?.w).toBeLessThan(before?.w ?? 0);
    await shot(page, "media-cropped");
    await page.getByTestId("crop").click();
    await page.getByTestId("crop-whole").click();
    await page.getByTestId("crop-done").click();
    await expect.poll(after).toMatchObject({ crop: "", corners: "square" });
    expect((await after())?.w).toBeCloseTo(before?.w ?? 0, 6);
  });

  test("REQ-001 AC-3, REQ-003 AC-1: the built page opens a PDF file and plays a sound under its policy", async ({ browser }) => {
    const page = await (await browser.newContext()).newPage();
    const broken = await watchPolicy(page);
    await page.goto(`${BUILT_URL}/#${boardId()}`);
    await expect(page.getByTestId("board-canvas")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("connection-banner")).toBeHidden({ timeout: 10_000 });
    await page.getByTestId("picture-file").setInputFiles({ name: "report.pdf", mimeType: "application/pdf", buffer: pdfFile(2) });
    await expect(page.getByTestId("pdf-page").locator("img")).toHaveCount(2);
    await page.getByTestId("pdf-add").click();
    await expect(page.getByTestId("pdf-dialog")).toBeHidden({ timeout: 15_000 });
    await page.getByTestId("picture-file").setInputFiles({ name: "tone.wav", mimeType: "audio/wav", buffer: wavFile() });
    await expect(page.getByTestId("selection-status")).toHaveText(/^Sound: tone\.wav/, { timeout: 15_000 });
    await page.getByTestId("play-media").click();
    await expect(page.getByTestId("media-play")).toBeVisible();
    expect(broken).toEqual([]);
  });
});
