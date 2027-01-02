import { randomUUID } from "node:crypto";
import { addItem, startThread } from "board-model";
import pg from "pg";
import pino from "pino";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryMail, type MailStore, type Parcel } from "../src/mail-people.ts";
import { createMemoryMembership } from "../src/membership.ts";
import { escapeHtml, placeLink, writeLetter, type NewsItem } from "../src/news-letter.ts";
import { createNewsMail, createSender, failure, type MailSettings, type Sent } from "../src/news-mail.ts";
import { createMemoryNotices, type Notice, type NoticeStore } from "../src/notices.ts";
import { readSettings } from "../src/settings.ts";
import { mailSettings } from "../src/startup.ts";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { visitBoard } from "./board-visit.ts";
import { logLines } from "./flaky-store.ts";
import { startMailStub, type MailStub } from "./mail-stub.ts";

const ADMIN_URL = process.env.TEST_DATABASE_URL;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const START = Date.parse("2027-01-01T10:00:00Z");
const at = (ms: number) => new Date(START + ms);
const notice = (userId: string, message: string, ms = 0): Notice => ({ board: "board:a", userId, message, thread: "t", kind: "mention", author: "Ada", words: message, createdAt: at(ms) });

/** The same criteria run against each store. */
function contract(open: () => Promise<{ mail: MailStore; notices: NoticeStore }>): void {
  let mail: MailStore;
  let notices: NoticeStore;
  beforeAll(async () => void ({ mail, notices } = await open()));
  // Each test has people of its own, and the others stay out of its claims.
  const others: string[] = [];
  const meet = async (address: string | undefined = "a@b.test") => {
    const id = randomUUID();
    await mail.seen(id, address);
    return id;
  };
  const claim = (ms: number, except: string[] = []) => mail.claim(at(ms), at(ms - 10 * MINUTE), [...others, ...except]);
  const words = (parcel: Parcel | undefined) => parcel?.notices.map(({ message }) => message);
  afterEach(async () => {
    for (let left = await claim(DAY * 40); left; left = await claim(DAY * 40)) others.push(left.userId);
  });

  it("AC-1: one claim takes all that waits, once its oldest news waited 10 minutes", async () => {
    const id = await meet();
    await notices.add([notice(id, "one"), notice(id, "two", 9 * MINUTE)]);
    expect(await claim(9 * MINUTE)).toBeUndefined();
    const parcel = await claim(10 * MINUTE);
    expect([parcel?.userId, parcel?.address, words(parcel)]).toEqual([id, "a@b.test", ["two", "one"]]);
    expect(parcel?.stopCode).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await claim(DAY * 2)).toBeUndefined();
    await notices.add([notice(id, "three", 11 * MINUTE)]);
    expect(words(await claim(21 * MINUTE))).toEqual(["three"]);
  });

  it("AC-1: what a person read on the page needs no mail", async () => {
    const id = await meet();
    await notices.add([notice(id, "one")]);
    await notices.clear(id);
    expect(await claim(DAY)).toBeUndefined();
  });

  it("AC-1: a mail that didn't go out gives its news back, and a round can pass a person over", async () => {
    const id = await meet();
    await notices.add([notice(id, "one")]);
    const parcel = (await claim(DAY)) as Parcel;
    await mail.release(parcel);
    expect(await claim(DAY, [id])).toBeUndefined();
    expect(words(await claim(DAY))).toEqual(["one"]);
  });

  it("AC-2: a person gets mail once a day, or none", async () => {
    const id = await meet();
    expect(await mail.read(id)).toEqual({ choice: "soon", address: "a@b.test" });
    await mail.choose(id, "daily");
    await notices.add([notice(id, "one")]);
    expect(words(await claim(10 * MINUTE))).toEqual(["one"]);
    await notices.add([notice(id, "two", 20 * MINUTE)]);
    expect(await claim(DAY / 2)).toBeUndefined();
    expect(words(await claim(DAY + 10 * MINUTE))).toEqual(["two"]);
    await mail.choose(id, "never");
    await notices.add([notice(id, "three", DAY * 2)]);
    expect(await claim(DAY * 4)).toBeUndefined();
    // The news from the time without mails stays on the page.
    await mail.choose(id, "soon");
    expect(await claim(DAY * 4)).toBeUndefined();
    expect(await mail.read(id)).toMatchObject({ choice: "soon" });
  });

  it("AC-2: the code of a mail stops the mails", async () => {
    const id = await meet();
    await notices.add([notice(id, "one")]);
    const parcel = (await claim(DAY)) as Parcel;
    expect([await mail.stop(parcel.stopCode), await mail.stop("x".repeat(43))]).toEqual([true, false]);
    expect((await mail.read(id)).choice).toBe("never");
  });

  it("AC-3: no address, no mail", async () => {
    const id = await meet();
    await mail.seen(id, undefined);
    await notices.add([notice(id, "one")]);
    expect([await claim(DAY), await mail.read(id)]).toEqual([undefined, { choice: "soon" }]);
    await mail.seen(id, "new@b.test");
    expect(await mail.read(id)).toMatchObject({ address: "new@b.test" });
    await mail.forget(new Date(Date.now() + DAY));
    expect(await mail.read(id)).toEqual({ choice: "soon" });
    const nobody = randomUUID();
    expect(await mail.read(nobody)).toEqual({ choice: "soon" });
    await mail.choose(nobody, "daily");
    expect(await mail.read(nobody)).toEqual({ choice: "daily" });
  });
}

describe("0000164 REQ-001: the memory store", () =>
  contract(() => {
    const notices = createMemoryNotices();
    return Promise.resolve({ notices, mail: createMemoryMail(notices) });
  }));

describe.skipIf(ADMIN_URL === undefined)("0000164 REQ-001: the PostgreSQL store", () => {
  const database = `mail_${randomUUID().replaceAll("-", "")}`;
  const query = async (sql: string) => {
    const client = new pg.Client({ connectionString: ADMIN_URL });
    await client.connect();
    return client.query(sql).finally(() => client.end());
  };
  let store: BoardStore | undefined;
  afterAll(async () => {
    await store?.close();
    await query(`DROP DATABASE IF EXISTS ${database}`);
  });
  contract(async () => {
    await query(`CREATE DATABASE ${database}`);
    const url = new URL(ADMIN_URL ?? "postgres://unused");
    url.pathname = `/${database}`;
    store = await openBoardStore(url.toString(), pino({ level: "silent" }));
    return { mail: store.mail as MailStore, notices: store.notices as NoticeStore };
  });

  it("AC-1: two servers never mail the same news", async () => {
    const { mail, notices } = store as Required<BoardStore>;
    const id = randomUUID();
    await mail.seen(id, "a@b.test");
    await notices.add([notice(id, "one")]);
    const parcels = await Promise.all([1, 2, 3].map(() => mail.claim(at(DAY), at(DAY), [])));
    expect(parcels.filter(Boolean)).toHaveLength(1);
  });
});

describe("0000164 REQ-001: the letter", () => {
  const item: NewsItem = { board: "board:plan", thread: "t1", kind: "mention", author: "Ada", words: "Look\nhere", title: "Plan & <b>go</b>" };

  it("AC-1: one thing stands in the subject, with a link to its place", () => {
    const letter = writeLetter([item], "https://b.test", "https://s.test/stop?code=x");
    expect(letter.subject).toBe("Ada named you in a comment on Plan & <b>go</b>");
    expect(letter.text).toContain("  Look here\n  https://b.test/#plan?at=t1\n");
    expect(letter.text).toMatch(/Stop these mails: https:\/\/s\.test\/stop\?code=x$/);
    expect(letter.html).toContain("Plan &amp; &lt;b&gt;go&lt;/b&gt;");
    expect(letter.html).toContain('<a href="https://b.test/#plan?at=t1">');
    expect(letter.html).not.toContain("<b>");
  });

  it("AC-1: says what happened in each case, and counts what it leaves out", () => {
    const kinds = ["answer", "follow", "object", "card"] as const;
    const { text } = writeLetter(kinds.map((kind) => ({ ...item, kind, title: "", words: "" })), "https://b.test", "s");
    for (const words of ["answered you", "wrote a comment", "named you", "gave you a task"]) expect(text).toContain(`Ada ${words} on plan\n  https`);
    const many = writeLetter(Array.from({ length: 23 }, () => item), "https://b.test", "s");
    expect([many.subject, many.text.includes("3 more on your home page: https://b.test/"), many.html.includes("3 more on your home page")]).toEqual(["23 new things for you on Live Board", true, true]);
    expect(writeLetter(Array.from({ length: 20 }, () => item), "https://b.test", "s").text).not.toContain("more on");
    expect(() => writeLetter([], "", "")).toThrow();
  });

  it("escapes each sign of HTML, and builds a link", () => {
    expect([escapeHtml(`<a href="x">'&`), placeLink("https://b.test", "board:a", "t")]).toEqual(["&lt;a href=&quot;x&quot;&gt;&#39;&amp;", "https://b.test/#a?at=t"]);
  });
});

describe("0000164 REQ-001: the rounds", () => {
  const setup = async (answers: Sent[] = []) => {
    const [notices, members, { stream, lines }] = [createMemoryNotices(), createMemoryMembership(), logLines()];
    const mail = createMemoryMail(notices);
    for (const id of ["ada", "bo"]) {
      await members.open(`board:${id}`, { userId: id, name: id });
      await mail.seen(id, `${id}@b.test`);
      await notices.add([{ ...notice(id, `for ${id}`), board: `board:${id}` }]);
    }
    const sent: string[] = [];
    const news = createNewsMail({
      settings: { pageUrl: "https://b.test", ownUrl: "https://s.test", waitMs: 0 },
      mail,
      members,
      summaries: () => Promise.resolve(new Map([["board:ada", { title: "Plan", updatedAt: new Date() }]])),
      send: (address, { subject }, stopLink) => {
        sent.push(`${address}: ${subject}`);
        expect(stopLink).toMatch(/^https:\/\/s\.test\/api\/v1\/mail\/stop\?code=[\w-]{43}$/);
        return Promise.resolve(answers.shift() ?? "sent");
      },
      logger: pino({}, stream),
    });
    return { news, sent, notices, members, mail, lines };
  };
  const [ADA, BO] = ["ada@b.test: Ada named you in a comment on Plan", "bo@b.test: Ada named you in a comment on bo"];

  it("AC-1: each person gets one mail", async () => {
    const { news, sent } = await setup();
    await news.round();
    await news.round();
    expect(sent).toEqual([ADA, BO]);
  });

  it("AC-1: one refused address waits for the next round, and the others get theirs", async () => {
    const { news, sent } = await setup(["later"]);
    await news.round();
    expect(sent).toEqual([ADA, BO]);
    await news.round();
    expect(sent).toEqual([ADA, BO, ADA]);
  });

  it("AC-1: a server that is away ends the round, and a final refusal never comes back", async () => {
    const { news, sent } = await setup(["away", "refused"]);
    await news.round();
    expect(sent).toEqual([ADA]);
    await news.round();
    await news.round();
    expect(sent).toEqual([ADA, ADA, BO]);
  });

  it("AC-3: says nothing about a board that the person left", async () => {
    const { news, sent, members } = await setup();
    await members.deleteBoard("board:ada", "ada");
    await news.round();
    expect(sent).toEqual([BO]);
  });

  it("AC-1: runs by itself, and goes on after a store that failed", async () => {
    vi.useFakeTimers();
    try {
      const { news, sent, members, lines } = await setup();
      const down = vi.spyOn(members, "rolesOf").mockRejectedValueOnce(new Error("database down"));
      news.start();
      await vi.advanceTimersByTimeAsync(1000);
      expect([sent, lines]).toMatchObject([[], [{ msg: "news not mailed", reason: "database down" }]]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(sent).toEqual([ADA, BO]);
      down.mockRestore();
      await news.stop();
      await vi.advanceTimersByTimeAsync(5000);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("0000164 REQ-001: the sender", () => {
  const letter = { subject: "Ada named you", text: "Hello", html: "<p>Hello</p>" };
  const settings = (port: number, more: Partial<MailSettings> = {}): MailSettings => ({ host: "127.0.0.1", port, from: "board@b.test", secure: false, startTls: false, pageUrl: "https://b.test", ownUrl: "https://s.test", waitMs: 0, ...more });
  let stub: MailStub;
  beforeEach(async () => void (stub = await startMailStub()));
  afterEach(() => stub.close());

  it("AC-1 and AC-2: sends a mail with a link that stops them", async () => {
    const send = createSender(settings(stub.port), pino({ level: "silent" }));
    expect(await send("ada@b.test", letter, "https://s.test/stop")).toBe("sent");
    const [mail] = stub.mails;
    for (const line of ["From: Live Board <board@b.test>", "To: ada@b.test", "Subject: Ada named you", "List-Unsubscribe: <https://s.test/stop>", "List-Unsubscribe-Post: List-Unsubscribe=One-Click", "Auto-Submitted: auto-generated"]) expect(mail).toContain(line);
  });

  it("AC-1: tells a final refusal from one for now, and logs no address", async () => {
    const { stream, lines } = logLines();
    const send = createSender(settings(stub.port), pino({}, stream));
    stub.refuse("RCPT", "550 no such user");
    expect(await send("ada@b.test", letter, "s")).toBe("refused");
    stub.refuse("RCPT", "450 try later");
    expect(await send("ada@b.test", letter, "s")).toBe("later");
    expect([lines.length, JSON.stringify(lines).includes("ada@")]).toEqual([2, false]);
  });

  it("AC-3: refuses a server without STARTTLS, unless the operator allows it", async () => {
    const send = createSender(settings(stub.port, { startTls: true, user: "u", password: "p" }), pino({ level: "silent" }));
    expect(await send("ada@b.test", letter, "s")).toBe("away");
    expect(stub.mails).toEqual([]);
  });

  it("sorts each failure", () => {
    expect(failure({ code: "EENVELOPE", command: "API" })).toBe("refused");
    expect([failure({ code: "EAUTH", responseCode: 535 }), failure(new Error("no connection")), failure(undefined), failure({ command: "STARTTLS", responseCode: 502 }), failure({ command: "RCPT TO", responseCode: 550 }), failure({ command: "DATA", responseCode: 451 })]).toEqual(["away", "away", "away", "away", "refused", "later"]);
  });
});

describe("0000164 REQ-001: the settings", () => {
  const full = { OIDC_ISSUER: "https://id.test", SMTP_HOST: "mail.test", SMTP_FROM: "a@b.test", PAGE_URL: "https://b.test/", API_URL: "https://s.test" };
  it("AC-3: no mail without a server, and a start that fails on half of the settings", () => {
    expect(mailSettings(readSettings({ OIDC_ISSUER: "https://id.test" }))).toBeUndefined();
    expect(mailSettings(readSettings({ ...full, AUTH_DISABLED: "true" }))).toBeUndefined();
    for (const name of ["SMTP_FROM", "PAGE_URL", "API_URL"]) expect(() => readSettings({ ...full, [name]: "" })).toThrow(`invalid settings: ${name}`);
    expect(mailSettings(readSettings(full))).toEqual({ host: "mail.test", port: 587, from: "a@b.test", secure: false, startTls: true, pageUrl: "https://b.test", ownUrl: "https://s.test", waitMs: 600_000 });
  });
  it("AC-3: signs in with a name, unless the operator switched that off", () => {
    const more = { ...full, SMTP_USER: "u", SMTP_SSL: "true", SMTP_STARTTLS: "false", MAIL_AFTER_MINUTES: "0.5" };
    expect(mailSettings(readSettings(more))).toMatchObject({ user: "u", password: "", secure: true, startTls: false, waitMs: 30_000 });
    expect(mailSettings(readSettings({ ...more, SMTP_AUTH: "false" }))).not.toHaveProperty("user");
  });
});

describe("0000164 REQ-001: a server with mail", () => {
  let harness: AgentHarness;
  let stub: MailStub;
  beforeAll(async () => {
    stub = await startMailStub();
    harness = await startAgentHarness({ mail: { host: "127.0.0.1", port: stub.port, from: "board@b.test", secure: false, startTls: false, pageUrl: "https://b.test", ownUrl: "https://s.test", waitMs: 0 } });
  });
  afterAll(async () => {
    await harness.close();
    await stub.close();
  });
  const call = (token: string, path: string, method = "GET", body?: unknown) =>
    fetch(`${harness.base}/api/v1/${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

  it("AC-1 to AC-3: news goes to the checked address, and the link in it stops the mails", async () => {
    const [ada, bo, cy] = [await harness.issuer.token("ada"), await harness.issuer.token("bo", "5m", { email: "bo@b.test", email_verified: true }), await harness.issuer.token("cy", "5m", { email: "cy@b.test", email_verified: false })];
    for (const token of [ada, bo, cy]) await harness.admit(token);
    await call(bo, "notices");
    await call(cy, "notices");
    expect(await (await call(bo, "mail")).json()).toEqual({ on: true, choice: "soon", address: "bo@b.test" });
    expect(await (await call(cy, "mail")).json()).toEqual({ on: true, choice: "soon", address: null });
    const visit = await visitBoard(harness, "alpha", ada);
    startThread(visit.doc, { x: 0, y: 0, on: "" }, { id: "ada", name: "ada" }, "Look", Date.now(), [{ id: "bo", name: "bo" }, { id: "cy", name: "cy" }]);
    await expect.poll(() => stub.mails.length, { timeout: 4000 }).toBe(1);
    const [mail = ""] = stub.mails;
    expect(mail).toContain("To: bo@b.test");
    const code = /stop\?code=([\w-]{43})>/.exec(mail.replace(/\r\n /g, ""))?.[1] ?? "";
    const stop = `${harness.base}/api/v1/mail/stop?code=${code}`;
    const page = await fetch(stop);
    expect([page.status, page.headers.get("content-security-policy"), (await page.text()).includes("<form")]).toEqual([200, expect.stringContaining("default-src 'none'"), true]);
    expect((await (await call(bo, "mail")).json()) as object).toMatchObject({ choice: "soon" });
    expect((await fetch(stop, { method: "POST", body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }) })).status).toBe(200);
    expect((await (await call(bo, "mail")).json()) as object).toMatchObject({ choice: "never" });
    visit.leave();
  });

  it("AC-2: takes one of three choices, and refuses the rest", async () => {
    const ada = await harness.issuer.token("ada");
    expect((await call(ada, "mail", "POST", { choice: "daily" })).status).toBe(204);
    expect(await (await call(ada, "mail")).json()).toMatchObject({ choice: "daily" });
    for (const body of [{ choice: "hourly" }, {}, { choice: "soon", more: 1 }]) expect((await call(ada, "mail", "POST", body)).status).toBe(400);
    const stop = `${harness.base}/api/v1/mail/stop`;
    const statuses = [fetch(stop), fetch(`${stop}?code=${"x".repeat(43)}`, { method: "POST" }), fetch(`${stop}?code=${"x".repeat(43)}`, { method: "DELETE" })];
    expect((await Promise.all(statuses)).map(({ status }) => status)).toEqual([404, 404, 405]);
  });

  it("AC-3: says so when the server sends no mail", async () => {
    const quiet = await startAgentHarness();
    const token = await quiet.issuer.token("ada");
    expect(await (await fetch(`${quiet.base}/api/v1/mail`, { headers: { Authorization: `Bearer ${token}` } })).json()).toEqual({ on: false });
    expect((await fetch(`${quiet.base}/api/v1/mail/stop?code=x`)).status).toBe(404);
    await quiet.close();
  });

  it("AC-3: takes one plain address from a token, and nothing else", async () => {
    const shown = async (email: unknown) => ((await (await call(await harness.issuer.token("dee", "5m", { email, email_verified: true }), "mail")).json()) as { address: string | null }).address;
    for (const bad of ["a@b.test, c@d.test", "a@b.test\r\nBcc: c@d.test", "<a@b.test>", "nobody", 7, `${"a".repeat(260)}@b.test`]) expect(await shown(bad)).toBeNull();
    expect(await shown("dee+x@b.test")).toBe("dee+x@b.test");
  });
});

describe("0000164 REQ-002: a board calls people", () => {
  let harness: AgentHarness;
  beforeAll(async () => void (harness = await startAgentHarness()));
  afterAll(() => harness.close());

  it("AC-1 and AC-3: an object names a member, and a follower hears of each comment", async () => {
    const [ada, bo] = [await harness.issuer.token("ada"), await harness.issuer.token("bo")];
    await harness.admit(ada, "follow");
    await harness.admit(bo, "follow");
    const ask = (token: string, path: string, method = "GET") => fetch(`${harness.base}/api/v1/${path}`, { method, headers: { Authorization: `Bearer ${token}` } });
    const kinds = async () => ((await (await ask(bo, "notices")).json()) as { notices: { kind: string; words: string }[] }).notices.map(({ kind, words }) => `${kind} ${words}`).sort();
    const following = async () => (await ask(bo, "boards/follow/follow")).json();
    expect(await following()).toEqual({ following: false });
    expect((await ask(bo, "boards/follow/follow", "POST")).status).toBe(204);
    expect(await following()).toEqual({ following: true });
    const visit = await visitBoard(harness, "follow", ada);
    addItem(visit.doc, { kind: "note", x: 0, y: 0, text: "@bo decide", named: "bo" });
    startThread(visit.doc, { x: 0, y: 0, on: "" }, { id: "ada", name: "ada" }, "Anyone?", Date.now());
    await expect.poll(kinds).toEqual(["follow Anyone?", "object @bo decide"]);
    expect((await ask(bo, "boards/follow/follow", "DELETE")).status).toBe(204);
    startThread(visit.doc, { x: 0, y: 0, on: "" }, { id: "ada", name: "ada" }, "@bo", Date.now(), [{ id: "bo", name: "bo" }]);
    startThread(visit.doc, { x: 0, y: 0, on: "" }, { id: "ada", name: "ada" }, "Quiet", Date.now());
    await expect.poll(kinds).toEqual(["follow Anyone?", "mention @bo", "object @bo decide"]);

    const stranger = await harness.issuer.token("eve");
    expect([(await ask(stranger, "boards/follow/follow", "POST")).status, (await ask(stranger, "boards/follow/activity")).status, (await ask(stranger, "boards/follow/follow", "DELETE")).status]).toEqual([403, 403, 204]);

    // REQ-003: the same board lists the work on it.
    const work = (await (await ask(bo, "boards/follow/activity")).json()) as { activity: Record<string, unknown>[] };
    expect(work.activity).toMatchObject([{ userId: "ada", name: "ada", added: 1, changed: 0, deleted: 0 }]);
    expect(Object.keys(work.activity[0] ?? {}).sort()).toEqual(["added", "changed", "deleted", "endedAt", "id", "items", "name", "startedAt", "userId"]);
    visit.leave();
  });
});
