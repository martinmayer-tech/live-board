import { addItem, itemsFromJson, listItems, picturesFromJson, startThread } from "board-model";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { addPictures, pictureFiles, watchDrops } from "./add-pictures.ts";
import { boardFile, dataAddress, drawingOf, readBoardFile, scaleFor, svgFile } from "./board-export.ts";
import { BoardPictures, MAX_SIDE, NO_PICTURE, PICTURE_ERRORS, type PictureParts } from "./board-pictures.ts";
import { watchClipboard } from "./clipboard.ts";
import { createHarness } from "./editor-harness.ts";

const ID = "a".repeat(43);
const picture = (size = 4) => new Blob([new Uint8Array(size)], { type: "image/png" });
const answer = (status: number, body: BodyInit | null = null) => Promise.resolve(new Response(body, { status }));
const ok = () => answer(201, JSON.stringify({ id: ID }));
let size = { width: 800, height: 400 };
let calls: { url: string; init: RequestInit | undefined }[];

function open(respond: (method: string) => Promise<Response>, over: Partial<PictureParts> = {}) {
  calls = [];
  const parts: PictureParts = {
    fetch: (url, init) => {
      calls.push({ url, init });
      return respond(init?.method ?? "GET");
    },
    decode: () => Promise.resolve({ ...size, close: vi.fn() }),
    shrink: () => Promise.resolve(new Blob(["small"], { type: "image/webp" })),
    addressOf: () => "blob:1",
    drop: vi.fn(),
    ...over,
  };
  return { pictures: new BoardPictures("https://sync.example", "board:alpha", () => Promise.resolve("t"), parts), parts };
}

beforeEach(() => {
  size = { width: 800, height: 400 };
});

describe("req-001-pictures: the pictures of a page (ADR-0120)", () => {
  it("0000143 REQ-002 AC-2: a file or a copy fetches the pictures that never were on the screen", async () => {
    const { pictures } = open(() => answer(200, new Uint8Array(6)));
    expect([(await pictures.blobOf(ID))?.size, (await pictures.blobOf(ID))?.size, await pictures.blobOf(NO_PICTURE), calls.length]).toEqual([6, 6, undefined, 1]);
    expect(await open(() => answer(404)).pictures.blobOf(ID)).toBeUndefined();
    expect(await open(() => answer(503)).pictures.blobOf(ID)).toBeUndefined();
  });

  it("adds a picture once, and shows it without a fetch", async () => {
    const { pictures } = open(ok);
    expect(await pictures.add(picture())).toEqual({ id: ID, w: 800, h: 400 });
    expect(calls).toMatchObject([{ url: "https://sync.example/api/v1/boards/alpha/pictures", init: { method: "POST", headers: { Authorization: "Bearer t", "Content-Type": "image/png" } } }]);
    expect([pictures.bitmapOf(ID)?.width, pictures.addressOf(ID), (await pictures.blobOf(ID))?.size, calls.length]).toEqual([800, "blob:1", 4, 1]);
    expect(pictures.state.get()).toEqual({ loaded: 1, busy: 0, notice: "" });
  });

  it("0000155 REQ-003 AC-1: brings each picture from another board once, with its bytes as they are", async () => {
    const [other, third] = ["b".repeat(43), "c".repeat(43)];
    const { pictures } = open((method) => (method === "GET" ? answer(200, new Uint8Array(6)) : ok()));
    await pictures.bring("beta", [other, other, third, NO_PICTURE]);
    const [here, there] = ["alpha", "beta"].map((board) => `https://sync.example/api/v1/boards/${board}/pictures`);
    expect(calls.map(({ url, init }) => [init?.method ?? "GET", url])).toEqual([["GET", `${there}/${other}`], ["POST", here], ["GET", `${there}/${third}`], ["POST", here]]);
    expect((calls[1]?.init?.body as Blob).size).toBe(6);
    expect(pictures.bitmapOf(other)?.width).toBe(800);
    expect(pictures.state.get()).toMatchObject({ busy: 0, notice: "" });
    await pictures.bring("beta", [other]);
    expect(calls).toHaveLength(4);
  });

  it("0000155 REQ-003 AC-2: says so when a picture can't come along", async () => {
    const replies: ((method: string) => Promise<Response>)[] = [() => answer(403), (method) => (method === "GET" ? answer(200, "x") : answer(413)), () => Promise.reject(new Error("offline"))];
    for (const reply of replies) {
      const { pictures } = open(reply);
      await pictures.bring("beta", [ID]);
      expect(pictures.state.get()).toMatchObject({ busy: 0, notice: PICTURE_ERRORS.other });
    }
  });

  it("makes a large picture smaller first", async () => {
    size = { width: 2 * MAX_SIDE, height: 1000 };
    const { pictures } = open(ok);
    expect(await pictures.add(picture())).toEqual({ id: ID, w: MAX_SIDE, h: 500 });
    expect(calls[0]?.init?.headers).toMatchObject({ "Content-Type": "image/webp" });
    size = { width: 100, height: 100 };
    await pictures.add(picture(6 * 1024 * 1024));
    expect((calls[1]?.init?.body as Blob).size).toBe(5);
  });

  it("says why a picture didn't go on the board", async () => {
    const notice = async (respond: () => Promise<Response>, over?: Partial<PictureParts>) => {
      const { pictures } = open(respond, over);
      expect(await pictures.add(picture(over?.shrink ? 6 * 1024 * 1024 : 4))).toBeUndefined();
      expect(pictures.state.get().busy).toBe(0);
      return pictures.state.get().notice;
    };
    expect(await notice(ok, { decode: () => Promise.reject(new Error("no picture")) })).toBe(PICTURE_ERRORS.type);
    expect(await notice(ok, { shrink: () => Promise.resolve(null) })).toBe(PICTURE_ERRORS.type);
    expect(await notice(() => answer(415))).toBe(PICTURE_ERRORS.type);
    expect(await notice(() => answer(409))).toBe(PICTURE_ERRORS.full);
    expect(await notice(() => answer(503))).toBe(PICTURE_ERRORS.save);
    expect(await notice(() => Promise.reject(new Error("offline")))).toBe(PICTURE_ERRORS.save);
    const { pictures } = open(() => answer(409));
    await pictures.add(picture());
    pictures.dismiss();
    expect(pictures.state.get().notice).toBe("");
  });

  it("loads a picture once, and tries again after a failure", async () => {
    vi.useFakeTimers();
    let up = false;
    const { pictures, parts } = open(() => answer(up ? 200 : 503, up ? "bytes" : null));
    expect([pictures.bitmapOf(ID), pictures.addressOf(ID)]).toEqual([undefined, undefined]);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    up = true;
    await vi.advanceTimersByTimeAsync(2000);
    expect([calls.length, calls[1]?.url, pictures.state.get().loaded, pictures.addressOf(ID)]).toEqual([2, `https://sync.example/api/v1/boards/alpha/pictures/${ID}`, 1, "blob:1"]);
    pictures.destroy();
    expect(parts.drop).toHaveBeenCalledWith("blob:1");
    vi.useRealTimers();
  });

  it("gives up on a missing picture, after four failures, and on a closed page", async () => {
    vi.useFakeTimers();
    const asks = async (status: number, close = false) => {
      const { pictures } = open(() => answer(status));
      pictures.bitmapOf(ID);
      pictures.bitmapOf(NO_PICTURE);
      await vi.advanceTimersByTimeAsync(0);
      if (close) pictures.destroy();
      await vi.advanceTimersByTimeAsync(200_000);
      return calls.length;
    };
    expect([await asks(404), await asks(503), await asks(503, true)]).toEqual([1, 4, 1]);
    vi.useRealTimers();
  });
});

describe("req-001-pictures: pictures on the board", () => {
  it("puts them in the middle or at a place, at a fitting size", async () => {
    const h = createHarness();
    const { w: width, h: height } = { w: 800, h: 600 };
    h.editor.insertPicture({ id: ID, w: 100, h: 50 });
    expect(h.items()[0]).toMatchObject({ kind: "image", picture: ID, x: width / 2 - 50, y: height / 2 - 25, w: 100, h: 50 });
    expect(h.selected()).toEqual([h.items()[0]!.id]);
    h.editor.undo();
    expect(h.items()).toEqual([]);
    const add = vi.fn(() => Promise.resolve<{ id: string; w: number; h: number } | undefined>({ id: ID, w: 4000, h: 100 }));
    add.mockResolvedValueOnce(undefined);
    await addPictures([picture(), picture(), picture()] as File[], { add }, h.editor, { x: 0, y: 0 });
    expect(h.items().map(({ x, y, w }) => [x, y, w])).toEqual([[-240, -6, 480], [-216, 18, 480]]);
  });

  it("keeps the shape of a picture when a corner grows it", () => {
    const h = createHarness();
    const id = addItem(h.doc, { kind: "image", picture: ID, x: 0, y: 0, w: 100, h: 50 });
    h.editor.select([id]);
    h.editor.resize({ clientX: 100, clientY: 50, pointerId: 1, button: 0 } as PointerEvent, "se", { x: 100, y: 50 });
    h.editor.pointerMove({ clientX: 200, clientY: 50, pointerId: 1 } as PointerEvent, { x: 200, y: 50 });
    expect(h.item(id)).toMatchObject({ w: 200, h: 100 });
  });

  it("takes pictures from the clipboard, unless it holds text too", () => {
    const listeners = new Map<string, (e: unknown) => void>();
    const page = { addEventListener: (name: string, run: (e: unknown) => void) => listeners.set(name, run), removeEventListener: () => {} };
    const editor = { copy: () => false, pasteFrom: vi.fn(() => true), deleteSelected: () => {} };
    const onPictures = vi.fn();
    watchClipboard(page, editor, onPictures);
    const file = new File(["x"], "a.png", { type: "image/png" });
    const paste = (text: string, files = [file]) => listeners.get("paste")?.({ target: { tagName: "CANVAS" }, preventDefault: () => {}, clipboardData: { files, getData: () => text } });
    paste("");
    expect([onPictures.mock.calls, editor.pasteFrom.mock.calls.length]).toEqual([[[[file]]], 0]);
    paste("cells");
    paste("", [new File(["x"], "a.pdf", { type: "application/pdf" })]);
    expect([onPictures.mock.calls.length, editor.pasteFrom.mock.calls.length]).toEqual([1, 2]);
  });

  it("takes dropped pictures, and opens no other file in their place", () => {
    const host = new EventTarget();
    const onDrop = vi.fn();
    const stop = watchDrops(host as HTMLElement, onDrop);
    const drop = (files?: File[]) => {
      const event = Object.assign(new Event("drop", { cancelable: true }), files ? { dataTransfer: { files } } : {});
      host.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const file = new File(["x"], "a.png", { type: "image/png" });
    expect(pictureFiles([file, new File(["x"], "a.pdf", { type: "application/pdf" })])).toEqual([file]);
    expect([drop([file]), drop([]), drop(), onDrop.mock.calls.length]).toEqual([true, true, true, 1]);
    const over = new Event("dragover", { cancelable: true });
    host.dispatchEvent(over);
    stop();
    expect([over.defaultPrevented, drop([file]), onDrop.mock.calls.length]).toEqual([true, false, 1]);
  });
});

describe("req-002-export: files from a board", () => {
  let doc: Y.Doc;
  const measure = (text: string, size: number) => text.length * size;
  beforeEach(() => {
    doc = new Y.Doc();
  });

  it("draws the whole board with a margin, a selection, or one frame", () => {
    expect(drawingOf([], [])).toBeUndefined();
    addItem(doc, { kind: "note", id: "n", x: 0, y: 0, w: 100, h: 100 });
    expect(drawingOf(listItems(doc), [])?.box).toEqual({ x: -40, y: -40, w: 180, h: 180 });
    addItem(doc, { kind: "frame", id: "f", x: 200, y: 0, w: 300, h: 200, z: 1 });
    addItem(doc, { kind: "shape", id: "s", x: 210, y: 10, w: 50, h: 50, z: 2 });
    const items = listItems(doc);
    expect(drawingOf(items, [])?.box).toEqual({ x: -40, y: -68, w: 580, h: 308 });
    const frame = drawingOf(items, items.filter(({ id }) => id === "f"));
    expect([frame?.box, frame?.items.map(({ id }) => id)]).toEqual([{ x: 200, y: 0, w: 300, h: 200 }, ["f", "s"]]);
  });

  it("writes an SVG that holds text and pictures safely", () => {
    addItem(doc, { kind: "frame", x: 0, y: 0, w: 400, h: 400, text: `A & "B"` });
    addItem(doc, { kind: "text", x: 0, y: 0, w: 400, h: 40, text: "</text><script>\u0007" });
    addItem(doc, { kind: "image", picture: ID, x: 0, y: 100, w: 50, h: 40, alt: "A <cat>" });
    addItem(doc, { kind: "image", picture: "b".repeat(43), x: 0, y: 200, w: 50, h: 40 });
    const svg = svgFile(drawingOf(listItems(doc), [])!, measure, (id) => (id === ID ? "data:image/png;base64,AA==" : undefined));
    expect(svg).toContain('viewBox="-40 -68 480 508"');
    expect(svg).toContain("A &#38; &#34;B&#34;");
    expect(svg).toContain("&#60;/text&#62;&#60;script&#62;</tspan>");
    expect(svg).toContain('<image x="0" y="100" width="50" height="40" href="data:image/png;base64,AA==" preserveAspectRatio="none"><title>A &#60;cat&#62;</title></image>');
    expect(svg).toContain('<rect x="0" y="200" width="50" height="40" fill="#e6e6e1"></rect>');
    expect(svg).toContain("font-size=");
    expect(svg).not.toContain("script>");
  });

  it("keeps a PNG inside the limits of a graphics card", () => {
    expect([scaleFor({ x: 0, y: 0, w: 100, h: 100 }), scaleFor({ x: 0, y: 0, w: 16_384, h: 10 }), scaleFor({ x: 0, y: 0, w: 8000, h: 16_000 })]).toEqual([2, 0.5, 0.5]);
  });

  it("brings a board and its pictures to another board", async () => {
    addItem(doc, { kind: "image", id: "one", picture: ID, x: 0, y: 0, w: 50, h: 40 });
    addItem(doc, { kind: "image", id: "two", picture: "b".repeat(43), x: 0, y: 0, w: 50, h: 40, z: 1 });
    addItem(doc, { kind: "note", id: "n", x: 0, y: 0, z: 2 });
    startThread(doc, { x: 0, y: 0, on: "" }, { id: "u", name: "Ada" }, "stays", 1);
    const blob = new Blob([new Uint8Array(70_000).fill(7)], { type: "image/png" });
    const json = await boardFile(drawingOf(listItems(doc), [])!, { blobOf: (id) => Promise.resolve(id === ID ? blob : undefined) });
    expect([itemsFromJson(json)?.length, [...picturesFromJson(json).values()]]).toEqual([3, [await dataAddress(blob)]]);
    const added: Blob[] = [];
    const add = (file: Blob) => {
      added.push(file);
      return Promise.resolve({ id: "c".repeat(43), w: 1, h: 1 });
    };
    const items = await readBoardFile(json, { add });
    expect([added[0]?.type, added[0]?.size, items?.map((item) => (item.kind === "image" ? item.picture[0] : item.kind))]).toEqual(["image/png", 70_000, ["c", "b", "note"]]);
    expect(await readBoardFile("no board", { add })).toBeUndefined();
    expect((await readBoardFile(json, { add: () => Promise.resolve(undefined) }))?.length).toBe(3);
  });
});
