import { lookup as systemLookup } from "node:dns";
import { request as requestHttp } from "node:http";
import { request as requestHttps } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { MAX_LINK_ABOUT, MAX_LINK_TITLE, isWebAddress, lineOf, siteOf } from "board-model";
import { RouteError } from "./http.ts";
import { MAX_PICTURE_BYTES, pictureId, pictureType, type PictureStore } from "./pictures.ts";

/** Reads what is behind a web link: the title, the words, and the picture of the page (ADR-0153). */
export interface LinkPreview {
  title: string;
  about: string;
  site: string;
  /** The hash of a picture of the board, or nothing. */
  cover: string;
}
export interface LinkPreviews {
  /** Empty fields mean that the page says nothing, or that it didn't answer. */
  read(url: unknown, board: string): Promise<LinkPreview>;
}

const MAX_PAGE_BYTES = 512 * 1024;
const MAX_JSON_BYTES = 64 * 1024;
const MAX_REDIRECTS = 4;
/** All the requests for one link together. */
const MAX_MS = 8000;

/** Every range that isn't a place on the public internet. */
const closed = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) closed.addSubnet(net, bits, "ipv4");
/** The public addresses of version 6. Some ranges inside carry an address of version 4, or mean nothing. */
const open = new BlockList();
open.addSubnet("2000::", 3, "ipv6");
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) closed.addSubnet(net, bits, "ipv6");

/** True for an address on the public internet. The server never reads any other, since it can reach its own network. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !closed.check(address, "ipv4");
  return family === 6 && !address.includes("%") && open.check(address, "ipv6") && !closed.check(address, "ipv6");
}

/** A name lookup that refuses a name with any address inside. The socket connects to the address that passed, so no second lookup can change it. */
export const publicLookup = (find: LookupFunction = systemLookup): LookupFunction => (hostname, options, callback) => {
  find(hostname, { ...options, all: true }, (err, found) => {
    const all = Array.isArray(found) ? found : [];
    const [first] = all;
    if (err || !first || !all.every(({ address }) => isPublicAddress(address))) return callback(err ?? Object.assign(new Error("not a public address"), { code: "ENOTFOUND" }), []);
    if (options.all) callback(null, all);
    else callback(null, first.address, first.family);
  });
};

export interface Answer {
  type: string;
  bytes: Buffer;
  /** The address after every redirect. */
  url: string;
}
/** Reads at most `most` bytes of an address. Nothing means that it gave no answer that counts. */
export type Reader = (url: string, most: number, signal: AbortSignal) => Promise<Answer | undefined>;

interface Hop extends Answer {
  next: string | undefined;
}

/** Reads an address of the public internet, and follows its redirects, each with the same checks. */
export function createReader(lookup: LookupFunction = publicLookup(), isOpen: (host: string, port: string) => boolean = (host, port) => port === "" && (isIP(host) === 0 || isPublicAddress(host))): Reader {
  const hop = (address: string, most: number, signal: AbortSignal) =>
    new Promise<Hop | undefined>((resolve, reject) => {
      const url = new URL(address);
      const ask = url.protocol === "https:" ? requestHttps : requestHttp;
      // No cookie, no name of the person, and no packed answer, which could grow past the limit.
      const request = ask(url, { lookup, signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; live-board link preview)", Accept: "text/html,application/xhtml+xml,image/*;q=0.8,*/*;q=0.5", "Accept-Encoding": "identity" } }, (response) => {
        const { statusCode = 0, headers } = response;
        const type = headers["content-type"] ?? "";
        const done = (next: string | undefined, bytes = Buffer.alloc(0)) => {
          response.destroy();
          resolve({ type, bytes, url: address, next });
        };
        if (statusCode >= 300 && statusCode < 400 && headers.location) return done(URL.canParse(headers.location, address) ? new URL(headers.location, address).href : "");
        if (statusCode !== 200 || !["", "identity"].includes(headers["content-encoding"] ?? "")) {
          response.destroy();
          return resolve(undefined);
        }
        const parts: Buffer[] = [];
        let size = 0;
        response.on("data", (part: Buffer) => {
          parts.push(part);
          size += part.length;
          if (size >= most) done(undefined, Buffer.concat(parts).subarray(0, most));
        });
        response.on("end", () => done(undefined, Buffer.concat(parts)));
        response.on("error", reject);
      });
      request.on("error", reject);
      request.end();
    });
  return async (first, most, signal) => {
    let url = first;
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      if (!isWebAddress(url)) return undefined;
      const { hostname, port } = new URL(url);
      // A bare address never goes through the lookup.
      if (!isOpen(hostname.replace(/^\[|\]$/g, ""), port)) return undefined;
      const answer = await hop(url, most, signal);
      if (!answer) return undefined;
      if (answer.next === undefined) return answer;
      url = answer.next;
    }
    return undefined;
  };
}

const NAMED: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", middot: "·", bull: "•", copy: "©", reg: "®", trade: "™" };
const decoded = (text: string): string =>
  text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (whole, ten: string | undefined, sixteen: string | undefined, name: string | undefined) => {
    if (name) return NAMED[name.toLowerCase()] ?? whole;
    const code = ten ? Number(ten) : Number.parseInt(sixteen as string, 16);
    return code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? "" : String.fromCodePoint(code);
  });

/** The text of a page in the letters that it says it uses. */
export function pageText({ type, bytes }: Pick<Answer, "type" | "bytes">): string {
  const named = /charset\s*=\s*["']?([\w-]+)/i;
  const label = named.exec(type)?.[1] ?? named.exec(bytes.toString("latin1", 0, 2048))?.[1] ?? "utf-8";
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/** What the head of a page says about it. */
export function readHead(html: string): { title: string; about: string; site: string; picture: string } {
  const facts = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]{1,5000}>/gi)) {
    const given = new Map([...tag.matchAll(/([\w:-]{1,40})\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map(([, name = "", a, b, c]) => [name.toLowerCase(), a ?? b ?? c ?? ""]));
    const name = (given.get("property") ?? given.get("name") ?? "").toLowerCase();
    const content = decoded(given.get("content") ?? "").trim();
    // The first of two counts, as it does for other readers.
    if (name && content && !facts.has(name)) facts.set(name, content);
  }
  const first = (...names: string[]) => names.map((name) => facts.get(name)).find(Boolean) ?? "";
  const title = first("og:title", "twitter:title") || decoded(/<title\b[^>]{0,500}>([^<]{1,2000})/i.exec(html)?.[1] ?? "");
  return { title, about: first("og:description", "twitter:description", "description"), site: first("og:site_name", "application-name"), picture: first("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src") };
}

/** Sites that tell a program about their pages apart from the page, which needs a person. */
const TELLERS: readonly [RegExp, string][] = [
  [/^(?:youtube\.com|m\.youtube\.com|music\.youtube\.com|youtu\.be)$/, "https://www.youtube.com/oembed?format=json&url="],
  [/^vimeo\.com$/, "https://vimeo.com/api/oembed.json?url="],
  [/^open\.spotify\.com$/, "https://open.spotify.com/oembed?url="],
  [/^loom\.com$/, "https://www.loom.com/v1/oembed?format=json&url="],
];

const words = (value: unknown): string => (typeof value === "string" ? value : "");

export function createLinkPreviews(pictures: PictureStore, read: Reader = createReader(), maxMs = MAX_MS): LinkPreviews {
  const facts = async (url: string, signal: AbortSignal) => {
    const teller = TELLERS.find(([site]) => site.test(siteOf(url)))?.[1];
    const told = teller ? await read(`${teller}${encodeURIComponent(url)}`, MAX_JSON_BYTES, signal).catch(() => undefined) : undefined;
    if (told) {
      try {
        const answer = JSON.parse(told.bytes.toString("utf8")) as Record<string, unknown> | null;
        if (words(answer?.title)) return { title: words(answer?.title), about: words(answer?.author_name), site: words(answer?.provider_name), picture: words(answer?.thumbnail_url) };
      } catch {
        // The page itself may still say something.
      }
    }
    const page = await read(url, MAX_PAGE_BYTES, signal).catch(() => undefined);
    if (!page) return undefined;
    if (/^image\//i.test(page.type)) return { title: "", about: "", site: "", picture: page.url };
    if (!/^(?:text\/html|application\/xhtml\+xml)\b/i.test(page.type)) return undefined;
    const head = readHead(pageText(page));
    return { ...head, picture: head.picture && URL.canParse(head.picture, page.url) ? new URL(head.picture, page.url).href : "" };
  };
  const coverOf = async (address: string, board: string, signal: AbortSignal): Promise<string> => {
    const found = address ? await read(address, MAX_PICTURE_BYTES + 1, signal).catch(() => undefined) : undefined;
    const type = found && found.bytes.length <= MAX_PICTURE_BYTES ? pictureType(found.bytes) : undefined;
    if (!found || !type) return "";
    const id = pictureId(found.bytes);
    return (await pictures.add(board, id, { type, bytes: found.bytes }).catch(() => false)) ? id : "";
  };
  return {
    async read(url, board) {
      if (!isWebAddress(url)) throw new RouteError(400, "invalid-request");
      const signal = AbortSignal.timeout(maxMs);
      const found = await facts(url, signal);
      return {
        title: lineOf(found?.title ?? "", MAX_LINK_TITLE),
        about: lineOf(found?.about ?? "", MAX_LINK_ABOUT),
        site: lineOf(found?.site ?? "", MAX_LINK_TITLE),
        cover: await coverOf(found?.picture ?? "", board, signal),
      };
    },
  };
}
