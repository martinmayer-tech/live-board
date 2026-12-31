/*
 * The service worker of the built page (ADR-0140). It keeps the files of the page, so the page opens without a network.
 * It never keeps an answer of the server, a sign-in, or a board. The board keeps its own copy (ADR-0006).
 */

/** The parts of a service worker that this file uses. The page's own types know none of them. */
interface Worker {
  /** The build writes the files of the page here, and a version that changes with them. */
  __KEPT_FILES__: { version: string; files: readonly string[] };
  location: { origin: string };
  clients: { claim(): Promise<void> };
  addEventListener(type: "install" | "activate", listener: (event: { waitUntil(work: Promise<unknown>): void }) => void): void;
  addEventListener(type: "fetch", listener: (event: { request: Request; respondWith(answer: Promise<Response>): void }) => void): void;
}

const worker = self as unknown as Worker;
const { version, files } = worker.__KEPT_FILES__;
const PREFIX = "live-board-page-";
const NAME = PREFIX + version;
const kept = new Set(files);

const fromKept = async (path: string): Promise<Response | undefined> => (await caches.open(NAME)).match(path);

/** The page from the network, so an update shows at once. The kept page helps when the network or the server fails. */
async function page(request: Request): Promise<Response> {
  let answer: Response | undefined;
  try {
    answer = await fetch(request);
    if (answer.status < 500) return answer;
  } catch {
    // No network.
  }
  return (await fromKept("/")) ?? answer ?? Response.error();
}

worker.addEventListener("install", (event) => {
  event.waitUntil(caches.open(NAME).then((cache) => cache.addAll(files.map((path) => new Request(path, { cache: "no-cache" })))));
});

worker.addEventListener("activate", (event) => {
  const drop = async () => {
    for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== NAME) await caches.delete(name);
    await worker.clients.claim();
  };
  event.waitUntil(drop());
});

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== worker.location.origin) return;
  if (pathname === "/") event.respondWith(page(request));
  else if (kept.has(pathname)) event.respondWith(fromKept(pathname).then((found) => found ?? fetch(request)));
});
