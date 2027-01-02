import { addItem, itemsToJson, listItems, type ElementOf } from "board-model";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { addMedia, mediaFiles } from "./add-media.ts";
import { addFiles, pdfFiles } from "./add-pictures.ts";
import { saveBackup } from "./backup.ts";
import { MAX_FILE_MEDIA, boardFile, mediaBytes, readBoardFile } from "./board-export.ts";
import { BoardMedia, MAX_MEDIA_BYTES, MEDIA_ERRORS, newFileId } from "./board-media.ts";
import { NO_PICTURE, type BoardPictures } from "./board-pictures.ts";
import { BoardSession, HIDDEN_TEXT } from "./board-session.ts";
import { Store } from "./board-state.ts";
import { commandsOf } from "./commands.ts";
import { rowsFromItems } from "./csv-items.ts";
import { describeSelection } from "./describe-items.ts";
import { createHarness, type Harness } from "./editor-harness.ts";
import { findItems, replaceIn } from "./find-items.ts";
import { mount } from "./hook-runtime.ts";
import { itemSvg } from "./item-svg.ts";
import { playerOf } from "./known-players.ts";
import { WEB_PICTURE_SIZE, WEB_SIZE, mediaCard, webCard } from "./media-card.ts";
vi.mock("react", async (original) => ({ ...(await original<object>()), ...(await import("./hook-runtime.ts")).fakeReact }));
const { MediaPanel } = await import("./MediaPanel.tsx");
const { StyleBar } = await import("./StyleBar.tsx");

const [FILE, COVER] = ["f".repeat(43), "c".repeat(43)];
const measure = (text: string, size: number) => text.length * size * 0.5;
const box = { x: 0, y: 0, w: 320, h: 120 };
const one = <K extends "web" | "media">(item: { kind: K } & Partial<ElementOf<K>>): ElementOf<K> => {
  const doc = new Y.Doc();
  addItem(doc, { ...box, ...item } as never);
  return listItems(doc)[0] as unknown as ElementOf<K>;
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("0000169 REQ-001: cards for web pages", () => {
  let h: Harness;
  beforeEach(() => {
    h = createHarness();
    h.editor.onWebLink = vi.fn();
  });
  const paste = (text: string) => h.editor.pasteFrom({ getData: (type: string) => (type === "text/plain" ? text : "") } as unknown as DataTransfer);

  it("AC-1: a lone address becomes a card, which fills once the server answers", () => {
    expect(paste(" https://www.example.com/a?b=1 \n")).toBe(true);
    const [card] = h.items() as [ElementOf<"web">];
    expect(card).toMatchObject({ kind: "web", url: "https://www.example.com/a?b=1", title: "", ...WEB_SIZE });
    expect(h.editor.onWebLink).toHaveBeenCalledWith(card.id, card.url);
    h.editor.fillWebLink(card.id, { title: " A\npage ", about: "b".repeat(900), site: "Example", cover: COVER });
    expect(h.item(card.id)).toMatchObject({ title: "A page", site: "Example", cover: COVER, ...WEB_PICTURE_SIZE });
    expect((h.item(card.id) as ElementOf<"web">).about).toHaveLength(500);
    h.editor.undo();
    expect(h.items()).toEqual([]);
  });

  it("AC-1: words around an address stay text, and a card that a person sized keeps its size", () => {
    paste("see https://example.com");
    expect(h.items()).toMatchObject([{ kind: "text" }]);
    expect(h.editor.insertWebLink("ftp://example.com")).toBe(false);
    h.editor.insertWebLink("https://example.com");
    const card = h.items()[1] as ElementOf<"web">;
    h.editor.change(new Map([[card.id, { w: 500 }]]));
    h.editor.fillWebLink(card.id, { title: "T", about: "", site: "", cover: COVER });
    expect(h.item(card.id)).toMatchObject({ title: "T", w: 500, h: WEB_SIZE.h });
    h.editor.fillWebLink("gone", { title: "T", about: "", site: "", cover: "" });
    h.editor.setReadOnly(true);
    expect(h.editor.insertWebLink("https://example.com")).toBe(false);
  });

  it("AC-1: the card always shows the real address, whatever the other words say", () => {
    const card = webCard(one({ kind: "web", url: "https://evil.example/x", title: "Your bank", about: "Words ".repeat(60), site: "bank.example" }), measure, false);
    expect(card.texts[0]).toMatchObject({ text: "Your bank", bold: true });
    expect(card.texts.at(-1)?.text).toBe("bank.example, evil.example");
    expect(card.texts.at(-2)?.text).toMatch(/\.\.\.$/);
    expect(card.texts.every(({ y }) => y < 120)).toBe(true);
    expect(card.play).toBeNull();
    const bare = webCard(one({ kind: "web", url: "https://www.example.com/a", site: "Example.com" }), measure, true);
    expect(bare.texts.map(({ text }) => text)).toEqual(["https://www.example.com/a", "example.com"]);
    expect(bare.play).not.toBeNull();
    const long = webCard(one({ kind: "web", url: "https://evil.example/", site: "s".repeat(200) }), measure, false);
    expect(long.texts.at(-1)?.text).toBe("evil.example");
  });

  it("AC-1: a picture stands beside the words on a low card, and above them on a tall one", () => {
    const item = one({ kind: "web", url: "https://a.example", title: "T", cover: COVER });
    expect(webCard(item, measure, false)).toMatchObject({ cover: { x: 0, y: 0, w: 120, h: 120 } });
    const tall = webCard({ ...item, h: 270 }, measure, true);
    expect([tall.cover, tall.texts[0]?.x, tall.play]).toEqual([{ x: 0, y: 0, w: 320, h: 170 }, 12, { x: 160, y: 85, r: 26 }]);
  });

  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=42"],
    ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"],
    ["https://m.youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"],
    ["https://vimeo.com/123456789", "https://player.vimeo.com/video/123456789?dnt=1"],
    ["https://vimeo.com/123456789/abcdef1234", "https://player.vimeo.com/video/123456789?dnt=1&h=abcdef1234"],
    [`https://www.loom.com/share/${"a1".repeat(16)}?sid=1`, `https://www.loom.com/embed/${"a1".repeat(16)}`],
    [`https://open.spotify.com/intl-de/track/${"aB".repeat(11)}?si=x`, `https://open.spotify.com/embed/track/${"aB".repeat(11)}`],
  ])("AC-3: %s plays from its own site", (address, src) => {
    expect(playerOf(address, true)?.src).toBe(src);
    expect(playerOf(address, false)).toBeUndefined();
  });

  it.each(["https://evil.example/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=../../x", "https://www.youtube.com/@someone", "https://vimeo.com/about", "https://notvimeo.com/123456789", "https://open.spotify.com/", "no address"])("AC-3: %s has no player here", (address) => {
    expect(playerOf(address, true)).toBeUndefined();
  });

  it("AC-3: two presses play a known site, and open any other page in a window of its own", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { ...globalThis.window, open });
    h.editor.insertWebLink("https://youtu.be/dQw4w9WgXcQ");
    h.editor.insertWebLink("https://example.com/");
    const [video, page] = h.items() as [ElementOf<"web">, ElementOf<"web">];
    h.editor.openText(video.id);
    expect([h.editor.state.get().playing, open.mock.calls]).toEqual([video.id, []]);
    h.editor.play(null);
    h.editor.openText(page.id);
    expect([h.editor.state.get().playing, open.mock.calls]).toEqual([null, [["https://example.com/", "_blank", "noopener,noreferrer"]]]);
    vi.unstubAllGlobals();
  });

  it("AC-3: the player of another site has a closed frame, and goes with its card", () => {
    h.editor.insertWebLink("https://youtu.be/dQw4w9WgXcQ");
    const [card] = h.items() as [ElementOf<"web">];
    h.editor.play(card.id);
    const panel = mount(createElement(MediaPanel, { editor: h.editor, media: {} as BoardMedia }));
    expect(panel.named("media-frame")).toMatchObject({ src: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", sandbox: "allow-scripts allow-same-origin allow-popups allow-presentation" });
    h.editor.select([card.id]);
    h.editor.deleteSelected();
    expect(panel.has("media-panel")).toBe(false);
    expect(h.editor.state.get().playing).toBeNull();
  });

  it("the bar offers what fits the one object", () => {
    h.editor.insertWebLink("https://youtu.be/dQw4w9WgXcQ");
    const [card] = h.items() as [ElementOf<"web">];
    vi.stubGlobal("window", { innerWidth: 1200, innerHeight: 800 });
    const bar = mount(createElement(StyleBar, { editor: h.editor }));
    expect([bar.has("play-media"), bar.named("open-page")?.["href"], bar.has("crop"), bar.has("Delete web page")]).toEqual([true, card.url, false, true]);
    bar.click("read-page");
    expect(h.editor.onWebLink).toHaveBeenCalledTimes(2);
    bar.click("play-media");
    expect(h.editor.state.get().playing).toBe(card.id);
    vi.unstubAllGlobals();
  });

  it("the words of a card are found, told, and written to a table", () => {
    const card = one({ kind: "web", url: "https://www.example.com/a", title: "Plan", about: "Long words", site: "Example" });
    const sound = one({ kind: "media", file: FILE, type: "sound", name: "Call.mp3", seconds: 65 });
    expect([describeSelection([card], []), describeSelection([{ ...card, title: "" }], []), describeSelection([sound], [])]).toEqual(["Web page: Plan. example.com", "Web page: https://www.example.com/a", "Sound: Call.mp3. Plays 1:05"]);
    expect(describeSelection([{ ...sound, type: "video", seconds: 0 }], [])).toBe("Video: Call.mp3");
    expect([findItems([card, sound], "long"), findItems([card, sound], "example.com"), findItems([card, sound], "call")]).toEqual([[card], [card], [sound]]);
    expect([replaceIn(card, "plan", "Goal"), replaceIn(sound, "call", "Talk")]).toEqual([{ title: "Goal" }, { name: "Talk.mp3" }]);
    expect(rowsFromItems([card, sound]).slice(1).map((row) => row[1])).toEqual(["Plan\nhttps://www.example.com/a", "Call.mp3"]);
    const doc = new Y.Doc();
    const session = new BoardSession(doc, null, "ada");
    session.setPrivate(true);
    const hidden = [card, sound].map((item) => session.mask({ ...item, by: new BoardSession(doc, null, "other").author }));
    expect(hidden).toMatchObject([{ title: HIDDEN_TEXT, url: "", about: "", site: "", locked: true }, { name: HIDDEN_TEXT, file: NO_PICTURE, seconds: 0, locked: true }]);
    expect(findItems(hidden, "text")).toEqual([]);
    session.destroy();
  });
});

describe("0000169 REQ-002: videos and sounds on the server", () => {
  const calls: { url: string; method: string; body: unknown }[] = [];
  let answer: (url: string, method: string) => Response;
  const media = (rest = vi.fn(() => Promise.resolve())) => {
    calls.length = 0;
    return new BoardMedia("http://s.test/api/v1/boards/b1", () => Promise.resolve({ Authorization: "Bearer t" }), (url, init) => {
      if (init?.signal?.aborted) return Promise.reject(new Error("stopped"));
      calls.push({ url: url.slice(27), method: init?.method ?? "GET", body: init?.body });
      return Promise.resolve(answer(url, init?.method ?? "GET"));
    }, rest);
  };
  beforeEach(() => {
    answer = (url, method) => (url.endsWith("/media") ? Response.json({ parts: 3, partBytes: 4 }, { status: 201 }) : method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ done: false }));
  });
  const file = new File(["0123456789"], "a.webm", { type: "video/webm" });

  it("AC-1: sends a file in parts, tells how far it is, and keeps it for a press", async () => {
    const files = media();
    const shares: (number | undefined)[] = [];
    files.state.subscribe(() => shares.push(files.state.get().adding?.share));
    const sent = await files.send(file, "a.webm");
    if ("problem" in sent) throw new Error(sent.problem);
    expect(sent.id).toMatch(/^[\w-]{43}$/);
    expect(calls.map(({ url }) => url)).toEqual(["/b1/media", ...[0, 1, 2].map((part) => `/b1/media/${sent.id}/${part}`)]);
    expect(JSON.parse(calls[0]?.body as string)).toEqual({ id: sent.id, size: 10 });
    expect(await Promise.all(calls.slice(1).map(({ body }) => (body as Blob).text()))).toEqual(["0123", "4567", "89"]);
    expect(shares).toEqual([0, 1 / 3, 2 / 3, 1, undefined]);
    expect(await files.blobOf(sent.id)).toBe(file);
    expect(calls).toHaveLength(4);
    expect(new Set([newFileId(), newFileId()]).size).toBe(2);
  });

  it.each([[409, { error: "too-many-files" }, "full"], [413, {}, "large"], [403, {}, "save"]])("AC-4: a refusal with %i says why", async (status, body, problem) => {
    answer = () => Response.json(body, { status });
    expect(await media().send(file, "a")).toEqual({ problem });
    expect(calls).toHaveLength(1);
  });

  it("AC-4: a file of another kind goes off the server, and a large one never leaves the page", async () => {
    const begin = answer;
    answer = (url, method) => (url.endsWith("/0") ? new Response(null, { status: 415 }) : begin(url, method));
    expect(await media().send(file, "a", FILE)).toEqual({ problem: "type" });
    expect(calls.at(-1)).toMatchObject({ url: `/b1/media/${FILE}`, method: "DELETE" });
    expect(await media().send({ size: MAX_MEDIA_BYTES + 1 } as Blob, "a")).toEqual({ problem: "large" });
    expect(calls).toEqual([]);
  });

  it("AC-1: a break of the network takes another try, and a stop ends it", async () => {
    const begin = answer;
    let bad = 2;
    answer = (url, method) => (url.endsWith("/1") && bad-- > 0 ? new Response(null, { status: 503 }) : begin(url, method));
    const rest = vi.fn(() => Promise.resolve());
    expect(await media(rest).send(file, "a", FILE)).toEqual({ id: FILE });
    expect(rest.mock.calls).toEqual([[1000], [4000]]);
    bad = 9;
    expect(await media().send(file, "a", FILE)).toEqual({ problem: "save" });
    bad = 0;
    const files = media();
    files.state.subscribe(() => files.state.get().adding?.share === 1 / 3 && files.cancel());
    expect(await files.send(file, "a", FILE)).toEqual({ problem: "stopped" });
    expect(calls.at(-1)?.method).toBe("DELETE");
    expect(files.state.get().adding).toBeNull();
  });

  it("AC-2: reads a file in parts, holds the last three, and says nothing came when a part is missing", async () => {
    answer = (url) => (/media\/[^/]+$/.test(url) ? Response.json({ parts: 2, type: "audio/wav" }) : new Response(url.slice(-1)));
    const files = media();
    const shares: number[] = [];
    const blob = await files.blobOf("x1", { onShare: (share) => shares.push(share) });
    expect([await blob?.text(), blob?.type, shares]).toEqual(["01", "audio/wav", [0.5, 1]]);
    for (const id of ["x2", "x3", "x4"]) await files.blobOf(id);
    const before = calls.length;
    await files.blobOf("x4");
    expect(calls).toHaveLength(before);
    await files.blobOf("x1");
    expect(calls).toHaveLength(before + 3);
    answer = () => new Response(null, { status: 404 });
    expect(await media().blobOf("x1")).toBeUndefined();
  });

  it("AC-2: a copy brings its files from the other board, under the same ids", async () => {
    const begin = answer;
    answer = (url, method) => (url.includes("/b2/") ? (url.includes("lost") ? new Response(null, { status: 404 }) : /media\/[^/]+$/.test(url) ? Response.json({ parts: 1, type: "audio/wav" }) : new Response("sound")) : url.endsWith("/media") && calls.length > 8 ? Response.json({ error: "already-there" }, { status: 409 }) : begin(url, method));
    const files = media();
    expect(await files.bring("b2", [FILE, FILE, "lost"])).toBe(1);
    expect(calls.map(({ url, method }) => `${method} ${url}`).slice(0, 3)).toEqual([`GET /b2/media/${FILE}`, `GET /b2/media/${FILE}/0`, "POST /b1/media"]);
    answer = () => Response.json({ error: "already-there" }, { status: 409 });
    expect(await media().send(file, "a", FILE)).toEqual({ id: FILE });
  });

  it("asks the server about a page, and takes no answer for none", async () => {
    answer = () => Response.json({ title: "T", about: "", site: "", cover: "" });
    expect(await media().preview("https://a.example")).toMatchObject({ title: "T" });
    answer = () => new Response(null, { status: 503 });
    expect(await media().preview("https://a.example")).toBeUndefined();
    answer = () => {
      throw new Error("no network");
    };
    expect(await media().preview("https://a.example")).toBeUndefined();
  });
});

describe("0000169 REQ-002: videos and sounds on the board", () => {
  const facts = { type: "video" as const, seconds: 12, w: 1920, h: 1080, cover: new Blob(["jpeg"]) };
  const source = (sent: object = { id: FILE }) => ({ add: vi.fn(() => Promise.resolve({ id: COVER, w: 1, h: 1 })), tell: vi.fn(), media: { send: vi.fn(() => Promise.resolve(sent)) } }) as unknown as BoardPictures & { add: ReturnType<typeof vi.fn>; tell: ReturnType<typeof vi.fn> };

  it("AC-1: a video keeps its shape and its picture, and a sound gets a low card", async () => {
    const h = createHarness();
    const pictures = source();
    expect(await addMedia(new File(["x"], "trip.mp4"), pictures, h.editor, 0, { x: 0, y: 0 }, () => Promise.resolve(facts))).toBe(true);
    const [video] = h.items() as [ElementOf<"media">];
    expect(video).toMatchObject({ kind: "media", file: FILE, name: "trip.mp4", seconds: 12, cover: COVER });
    expect(video.w / video.h).toBeCloseTo(16 / 9);
    expect(h.selected()).toEqual([video.id]);
    h.editor.sizeBy(50, 0);
    const wider = h.item(video.id) as ElementOf<"media">;
    expect(wider.w / wider.h).toBeCloseTo(16 / 9);
    await addMedia(new File(["x"], "a.wav"), pictures, h.editor, 24, undefined, () => Promise.resolve({ type: "sound", seconds: 3, w: 0, h: 0 }));
    expect(h.items()[1]).toMatchObject({ type: "sound", w: 300, h: 72, cover: "" });
  });

  it("AC-4: a notice names each file that doesn't go on the board", async () => {
    const h = createHarness();
    const read = () => Promise.resolve(facts);
    const pictures = source({ problem: "full" });
    expect(await addMedia(new File(["x"], "a.mp4"), pictures, h.editor, 0, undefined, read)).toBe(false);
    await addMedia(new File(["x"], "b.mp4"), pictures, h.editor, 0, undefined, () => Promise.resolve(undefined));
    await addMedia({ name: "c.mp4", size: MAX_MEDIA_BYTES + 1 } as File, pictures, h.editor, 0, undefined, read);
    expect(pictures.tell.mock.calls).toEqual([[`a.mp4: ${MEDIA_ERRORS.full}`], ["b.mp4: This browser can't play the file."], [`c.mp4: ${MEDIA_ERRORS.large}`]]);
    const stopped = source({ problem: "stopped" });
    await addMedia(new File(["x"], "a.mp4"), stopped, h.editor, 0, undefined, read);
    expect([stopped.tell.mock.calls, h.items()]).toEqual([[], []]);
  });

  it("knows the files by their names and types, and opens one PDF file at a time", async () => {
    const files = [new File(["x"], "a.MOV"), new File(["x"], "b", { type: "audio/mpeg" }), new File(["x"], "c.png", { type: "image/png" }), new File(["x"], "d.pdf"), new File(["x"], "e", { type: "application/pdf" })];
    expect([mediaFiles(files).map(({ name }) => name), pdfFiles(files).map(({ name }) => name)]).toEqual([["a.MOV", "b"], ["d.pdf", "e"]]);
    const h = createHarness();
    await addFiles(files.slice(3), source(), h.editor);
    expect(h.editor.state.get().pdf?.name).toBe("d.pdf");
    h.editor.showPdf(null);
    h.editor.setReadOnly(true);
    h.editor.showPdf(files[3] ?? null);
    expect(h.editor.state.get().pdf).toBeNull();
  });

  it("AC-2: the panel loads a file, plays it, and tells a failure", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:1", revokeObjectURL: vi.fn() }));
    const h = createHarness();
    h.editor.insertMedia({ type: "sound", seconds: 1, w: 0, h: 0, file: FILE, name: "a.wav" });
    const [item] = h.items() as [ElementOf<"media">];
    const show = (blob: Blob | undefined) => mount(createElement(MediaPanel, { editor: h.editor, media: { blobOf: () => Promise.resolve(blob) } as unknown as BoardMedia }));
    h.editor.openText(item.id);
    const panel = show(new Blob(["x"]));
    expect(panel.text()).toContain("Loading 0%");
    await settle();
    expect(panel.named("media-play")).toMatchObject({ src: "blob:1", controls: true });
    (panel.named("media-play")?.["onError"] as () => void)();
    expect(panel.text()).toContain("can't play the file");
    panel.click("media-close");
    expect(panel.has("media-panel")).toBe(false);
  });

  it("draws a video with a strip, and a sound with its length, for SVG files too", () => {
    const video = one({ kind: "media", file: FILE, type: "video", name: "A long name of a video that never fits on its card", seconds: 75, cover: COVER, h: 180 });
    const card = mediaCard(video, measure);
    expect(card).toMatchObject({ cover: { w: 320, h: 180 }, strip: { y: 150, h: 30 }, play: { x: 160, y: 75 } });
    expect(card.texts.map(({ text }) => text)).toEqual([expect.stringMatching(/\.\.\.$/), "1:15"]);
    const svg = itemSvg(video, measure, () => "data:image/png;base64,AA");
    expect(svg.map(({ tag }) => tag)).toEqual(["rect", "image", "rect", "text", "text", "circle", "polygon"]);
    expect(svg[1]?.attrs).toMatchObject({ preserveAspectRatio: "xMidYMid slice" });
    expect(itemSvg(video, measure).map(({ tag }) => tag)).not.toContain("image");
    const sound = mediaCard(one({ kind: "media", file: FILE, type: "sound", seconds: 0, h: 72 }), measure);
    expect([sound.texts, sound.strip]).toEqual([[expect.objectContaining({ text: "Sound", x: 64, y: 27 })], null]);
    expect(itemSvg(one({ kind: "web", url: "https://a.example" }), measure)).toHaveLength(3);
  });

  it("AC-2: a board file holds the videos that fit, and gives them back", async () => {
    const items = [one({ kind: "media", file: FILE, type: "sound", name: "a", cover: COVER }), one({ kind: "media", file: "g".repeat(43), type: "video", name: "b" }), one({ kind: "media", file: NO_PICTURE, type: "video", name: "c" })];
    const blobs: Record<string, Blob> = { [FILE]: new Blob(["sound"], { type: "audio/wav" }), ["g".repeat(43)]: { size: MAX_FILE_MEDIA } as Blob };
    const blobOf = (id: string) => Promise.resolve(blobs[id]);
    expect(await mediaBytes(items, blobOf)).toEqual({ media: { [FILE]: "data:audio/wav;base64,c291bmQ=" }, missing: 1 });
    const tell = vi.fn();
    const picture = new Blob(["png"], { type: "image/png" });
    const json = await boardFile({ items, box }, { blobOf: () => Promise.resolve(picture), tell, media: { blobOf } });
    expect(tell.mock.calls).toEqual([["One video or sound is missing from the file. A board file holds 100 MB of them."]]);
    const send = vi.fn(() => Promise.resolve({ id: FILE }));
    const back = await readBoardFile(json, { add: () => Promise.resolve({ id: "n".repeat(43), w: 1, h: 1 }), media: { send } });
    expect(send.mock.calls).toEqual([[expect.objectContaining({ size: 5, type: "audio/wav" }), "the files of the board", FILE]]);
    expect(back?.find((item) => item.kind === "media" && item.name === "a")).toMatchObject({ file: FILE, cover: "n".repeat(43) });
  });

  it("AC-2: a backup holds the files of each board", async () => {
    const json = itemsToJson([one({ kind: "media", file: FILE, type: "sound", name: "a", cover: COVER })]);
    const asked: string[] = [];
    const fetchFn = (url: string) => {
      asked.push(url.slice(27));
      return Promise.resolve(url.endsWith("/file") ? new Response(json) : url.endsWith(FILE) ? Response.json({ parts: 1, type: "audio/wav" }) : new Response("x", { headers: { "Content-Type": "image/png" } }));
    };
    expect(await saveBackup([{ id: "a", title: "A", at: 0 }], "http://s.test", () => Promise.resolve("t"), { fetchFn })).toMatchObject({ saved: 1, missing: [] });
    expect(asked).toEqual(["/a/file", `/a/pictures/${COVER}`, `/a/media/${FILE}`, `/a/media/${FILE}/0`]);
  });

  it("the command list adds web pages and voice notes", () => {
    const h = createHarness();
    const run = (id: string) => commandsOf(h.editor).find((command) => command.id === id)?.run();
    run("web");
    expect(h.editor.state.get().dialog).toBe("web");
    run("voice");
    expect(h.editor.state.get().dialog).toBe("voice");
    h.editor.writer = "Ada";
    expect(h.editor.voiceName).toBe("Voice note by Ada");
    h.editor.author = "1 ada";
    expect(h.editor.voiceName).toBe("Voice note");
    expect(new Store({ a: 1 }).get()).toEqual({ a: 1 });
  });
});
