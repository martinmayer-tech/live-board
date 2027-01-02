import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo, LookupFunction } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createLinkPreviews, createReader, isPublicAddress, pageText, publicLookup, readHead, type Answer, type Reader } from "../src/link-preview.ts";
import { MAX_PICTURE_BYTES, createMemoryPictures, pictureId } from "../src/pictures.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";

const PNG = Buffer.from("\x89PNG\r\n\x1a\nrest", "latin1");
const signal = () => AbortSignal.timeout(2000);

describe("req-001-link-preview: the server reads the public internet alone", () => {
  it("AC-2: knows the addresses of private networks, in both versions", () => {
    expect(["8.8.8.8", "1.1.1.1", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "2a00:1450:4001::200e"].filter((address) => !isPublicAddress(address))).toEqual([]);
    const closed = [
      "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "192.0.2.1", "198.18.0.1",
      "::1", "::", "fe80::1", "fe80::1%eth0", "fc00::1", "fd12::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1", "2001::1", "3fff::1", "", "localhost", "127.1",
    ];
    expect(closed.filter(isPublicAddress)).toEqual([]);
  });

  const look = (found: { address: string; family: number }[] | Error, all = true) =>
    new Promise((resolve) => {
      const find = ((_name: string, _options: object, done: (err: Error | null, all: object) => void) => (found instanceof Error ? done(found, []) : done(null, found))) as unknown as LookupFunction;
      publicLookup(find)("name.example", { all }, (err, address, family) => resolve(err ? err.message : all ? address : [address, family]));
    });

  it("AC-2: refuses a name with any private address, and hands on the one that it checked", async () => {
    const [good, bad] = [{ address: "8.8.8.8", family: 4 }, { address: "10.0.0.1", family: 4 }];
    expect([await look([good]), await look([good], false), await look([good, bad]), await look([bad]), await look([]), await look(new Error("no such name"))]).toEqual([[good], ["8.8.8.8", 4], "not a public address", "not a public address", "not a public address", "no such name"]);
  });

  let server: Server | undefined;
  afterEach(() => void server?.close());
  /** A site on this computer. The reader takes it, since the test turns the check of the host off. */
  const site = async (listener: RequestListener) => {
    server = createServer(listener);
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    return `http://site.example:${(server.address() as AddressInfo).port}`;
  };
  const here = ((_name: string, options: { all?: boolean }, done: (err: null, a: unknown, b?: number) => void) => (options.all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4))) as unknown as LookupFunction;
  const reader = createReader(here, (host) => host === "site.example");

  it("AC-2: asks nobody at a private address, at another port, or by another protocol", async () => {
    let asked = 0;
    const base = await site((_request, response) => response.end(String(asked++)));
    const { port } = new URL(base);
    const read = createReader();
    const all = [`http://127.0.0.1:${port}/`, "http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/latest", "https://8.8.8.8:8443/", "ftp://8.8.8.8/", "file:///etc/passwd", "http://2130706433/", "http://0x7f.1/"];
    expect(await Promise.all(all.map((url) => read(url, 99, signal())))).toEqual(all.map(() => undefined));
    await expect(read("http://localhost/", 99, signal())).rejects.toThrow();
    expect(asked).toBe(0);
  });

  it("AC-2: follows a few redirects, and checks each one", async () => {
    const base = await site(({ url = "" }, response) => {
      const step = Number(url.slice(1));
      if (url === "/out") response.writeHead(302, { Location: "http://127.0.0.1/secret" }).end();
      else if (url === "/odd") response.writeHead(302, { Location: "http://[" }).end();
      else if (step > 0) response.writeHead(301, { Location: `/${step - 1}` }).end();
      else response.end("end");
    });
    expect((await reader(`${base}/4`, 99, signal()))?.url).toBe(`${base}/0`);
    expect([await reader(`${base}/5`, 99, signal()), await reader(`${base}/out`, 99, signal()), await reader(`${base}/odd`, 99, signal())]).toEqual([undefined, undefined, undefined]);
  });

  it("AC-2: stops at the limit, sends nothing about the person, and takes no packed answer", async () => {
    let headers: Record<string, unknown> = {};
    const base = await site((request, response) => {
      ({ headers } = request);
      if (request.url === "/packed") response.setHeader("Content-Encoding", "gzip");
      if (request.url === "/gone") response.statusCode = 404;
      response.setHeader("Content-Type", "text/html");
      response.end("x".repeat(5000));
    });
    expect((await reader(`${base}/`, 100, signal()))?.bytes).toHaveLength(100);
    expect((await reader(`${base}/`, 9000, signal()))?.bytes).toHaveLength(5000);
    expect(Object.keys(headers).sort()).toEqual(["accept", "accept-encoding", "connection", "host", "user-agent"]);
    expect([await reader(`${base}/packed`, 99, signal()), await reader(`${base}/gone`, 99, signal())]).toEqual([undefined, undefined]);
    await expect(reader("http://site.example:1/", 99, signal())).rejects.toThrow();
  });
});

describe("req-001-link-preview: what a page says about itself", () => {
  it("AC-1: reads the tags of the head in any order, and the title without them", () => {
    expect(readHead(`<META content='A &amp; B' property="og:title"><meta property=og:title content=second><meta name="description" content="&#87;ords &#x26; &nope; more"><meta property="og:site_name" content="Site"><meta property="og:image" content="/a.png?x=1&amp;y=2"><title>Other</title>`))
      .toEqual({ title: "A & B", about: "Words & &nope; more", site: "Site", picture: "/a.png?x=1&y=2" });
    expect(readHead(`<title lang="en">Plain &mdash; page</title><meta charset="utf-8"><meta name="twitter:image" content="b.png"><meta name="og:title" content=" ">`)).toEqual({ title: "Plain — page", about: "", site: "", picture: "b.png" });
    expect(readHead("nothing")).toEqual({ title: "", about: "", site: "", picture: "" });
    expect(readHead("<title>&#xd800;&#99999999;&#1114112;x</title>").title).toBe("&#99999999;x");
  });

  it("AC-1: reads the letters that the page says it uses", () => {
    const latin = Buffer.from("<meta charset=iso-8859-1>caf\xe9", "latin1");
    expect([pageText({ type: "text/html; charset=iso-8859-1", bytes: Buffer.from("caf\xe9", "latin1") }), pageText({ type: "text/html", bytes: latin }).slice(-4), pageText({ type: "text/html; charset=none-such", bytes: Buffer.from("café") }), pageText({ type: "text/html", bytes: Buffer.from("café") })]).toEqual(["café", "café", "café", "café"]);
  });

  const answers = (sites: Record<string, Partial<Answer>>): { read: Reader; asked: string[] } => {
    const asked: string[] = [];
    return { asked, read: (url) => (asked.push(url), sites[url] ? Promise.resolve({ type: "text/html", bytes: Buffer.alloc(0), url, ...sites[url] }) : Promise.reject(new Error("no answer"))) };
  };
  const page = (html: string) => ({ bytes: Buffer.from(html) });

  it("AC-1: gives the title, the words, the site, and the picture, which it keeps with the board", async () => {
    const pictures = createMemoryPictures();
    const { read } = answers({ "https://a.example/x": { ...page(`<title>\n A  page </title><meta property="og:image" content="img.png"><meta name="description" content="${"w".repeat(600)}">`), url: "https://b.example/y/z" }, "https://b.example/y/img.png": { type: "image/png", bytes: PNG } });
    const found = await createLinkPreviews(pictures, read).read("https://a.example/x", "board:a");
    expect(found).toEqual({ title: "A page", about: "w".repeat(500), site: "", cover: pictureId(PNG) });
    expect((await pictures.get("board:a", found.cover))?.type).toBe("image/png");
  });

  it("AC-1: says nothing for a page that doesn't answer, another kind of file, or a bad picture", async () => {
    const { read } = answers({
      "https://a.example/pdf": { type: "application/pdf", bytes: PNG }, "https://a.example/bad": page(`<title>T</title><meta property="og:image" content="http://[">`), "https://a.example/svg": page(`<title>T</title><meta property="og:image" content="s.svg">`),
      "https://a.example/s.svg": { type: "image/svg+xml", bytes: Buffer.from("<svg/>") }, "https://a.example/big": page(`<title>T</title><meta property="og:image" content="b.png">`), "https://a.example/b.png": { type: "image/png", bytes: Buffer.concat([PNG, Buffer.alloc(MAX_PICTURE_BYTES)]) },
      "https://a.example/p.png": { type: "image/png", bytes: PNG },
    });
    const previews = createLinkPreviews(createMemoryPictures(), read);
    const of = async (path: string) => Object.values(await previews.read(`https://a.example/${path}`, "board:a")).join("|");
    expect([await of("none"), await of("pdf"), await of("bad"), await of("svg"), await of("big"), await of("p.png")]).toEqual(["|||", "|||", "T|||", "T|||", "T|||", `|||${pictureId(PNG)}`]);
    const full = createLinkPreviews({ add: () => Promise.reject(new Error("down")), get: () => Promise.resolve(null) }, read);
    expect((await full.read("https://a.example/p.png", "board:a")).cover).toBe("");
    await expect(previews.read("file:///etc/passwd", "board:a")).rejects.toThrow("invalid-request");
  });

  it("AC-3: asks a player about its videos, and falls back to the page", async () => {
    const told = (title: unknown) => ({ type: "application/json", bytes: Buffer.from(JSON.stringify({ title, author_name: "Ada", provider_name: "YouTube", thumbnail_url: "https://i.example/t.png" })) });
    const ask = "https://www.youtube.com/oembed?format=json&url=";
    const [video, other] = ["https://youtu.be/abc", "https://www.youtube.com/watch?v=x&t=1"];
    const { read, asked } = answers({ [ask + encodeURIComponent(video)]: told("A talk"), "https://i.example/t.png": { type: "image/png", bytes: PNG }, [ask + encodeURIComponent(other)]: told(3), [other]: page("<title>Page</title>") });
    const previews = createLinkPreviews(createMemoryPictures(), read);
    expect(await previews.read(video, "board:a")).toEqual({ title: "A talk", about: "Ada", site: "YouTube", cover: pictureId(PNG) });
    expect(asked).not.toContain(video);
    expect((await previews.read(other, "board:a")).title).toBe("Page");
    expect((await createLinkPreviews(createMemoryPictures(), answers({ [ask + encodeURIComponent(video)]: page("no json"), [video]: page("<title>Page</title>") }).read).read(video, "board:a")).title).toBe("Page");
  });
});

describe("req-001-link-preview: the route", () => {
  let h: AgentHarness;
  afterEach(() => h.close());
  const ask = async (token: string, body: object) => {
    const answer = await fetch(`${h.base}/api/v1/boards/alpha/previews`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return [answer.status, await answer.json()] as [number, { error?: string }];
  };

  it("AC-1, AC-2: answers members alone, thirty times a minute, and not at all when it is off", async () => {
    const preview = { title: "A page", about: "", site: "", cover: "" };
    h = await startAgentHarness({ linkPreviews: { read: () => Promise.resolve(preview) } });
    const [ada, eve] = [await h.issuer.token("user-ada"), await h.issuer.token("user-eve")];
    await h.admit(ada);
    expect(await ask(ada, { url: "https://a.example" })).toEqual([200, preview]);
    expect((await ask(eve, { url: "https://a.example" }))[0]).toBe(403);
    const more = await Promise.all(Array.from({ length: 30 }, () => ask(ada, { url: "https://a.example" })));
    expect(more.filter(([status]) => status === 429)).toHaveLength(1);
    await h.close();
    h = await startAgentHarness();
    const bo = await h.issuer.token("user-bo");
    await h.admit(bo);
    expect(await ask(bo, { url: "https://a.example" })).toEqual([503, { error: "previews-off" }]);
  });
});
