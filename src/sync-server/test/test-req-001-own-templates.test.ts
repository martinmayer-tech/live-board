import { randomUUID } from "node:crypto";
import pg from "pg";
import pino from "pino";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openBoardStore, type BoardStore } from "../src/storage.ts";
import { createMemoryTemplates, MAX_TEMPLATE_LENGTH, MAX_TEMPLATES, type TemplateStore } from "../src/templates.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { createFlakyStore } from "./flaky-store.ts";

const ADMIN_URL = process.env.TEST_DATABASE_URL;

/** The same criteria run against each store. */
function contract(open: () => Promise<TemplateStore>): void {
  let store: TemplateStore;
  beforeAll(async () => {
    store = await open();
  });

  it("AC-1: keeps the templates of each person apart, and lists them by name", async () => {
    const [ada, bo, retro, plan] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as const;
    expect(await store.add(ada, retro, "Retro", "{1}")).toBe(true);
    expect(await store.add(ada, plan, "plan", "{2}")).toBe(true);
    expect((await store.list(ada)).map(({ id, name, createdAt }) => [id, name, createdAt instanceof Date])).toEqual([[plan, "plan", true], [retro, "Retro", true]]);
    expect([await store.file(ada, retro), await store.file(bo, retro), await store.list(bo)]).toEqual(["{1}", undefined, []]);
    expect([await store.remove(bo, retro), await store.remove(ada, retro), await store.remove(ada, retro)]).toEqual([false, true, false]);
    expect((await store.list(ada)).map(({ id }) => id)).toEqual([plan]);
  });

  it("AC-1: holds 30 for each person", async () => {
    const user = randomUUID();
    const added = await Promise.all(Array.from({ length: MAX_TEMPLATES + 2 }, () => store.add(user, randomUUID(), "One", "{}")));
    expect(added.filter(Boolean)).toHaveLength(MAX_TEMPLATES);
    expect(await store.list(user)).toHaveLength(MAX_TEMPLATES);
  });
}

describe("0000155 REQ-001: the memory store", () => contract(() => Promise.resolve(createMemoryTemplates())));

describe.skipIf(ADMIN_URL === undefined)("0000155 REQ-001: the PostgreSQL store", () => {
  const database = `templates_${randomUUID().replaceAll("-", "")}`;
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
    return store.templates as TemplateStore;
  });
});

describe("0000155 REQ-001: the routes", () => {
  let harness: AgentHarness;
  let ada: string;
  let bo: string;
  beforeEach(async () => {
    harness = await startAgentHarness();
    [ada, bo] = [await harness.issuer.token("user-ada"), await harness.issuer.token("user-bo")];
  });
  afterEach(() => harness.close());
  const call = (token: string, method = "GET", path = "", body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${harness.base}/api/v1/templates${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const status = async (...args: Parameters<typeof call>) => (await call(...args)).status;

  it("AC-1: a person adds, lists, reads, and deletes, and nobody else can", async () => {
    const added = await call(ada, "POST", "", { name: "  Our\u200b retro ", file: "{}" });
    const { id, name } = (await added.json()) as { id: string; name: string };
    expect([added.status, name]).toEqual([201, "Our retro"]);
    const { templates } = (await (await call(ada)).json()) as { templates: Record<string, string>[] };
    expect(templates).toEqual([{ id, name, createdAt: expect.stringMatching(/^\d{4}-.*Z$/) as string }]);
    expect(await (await call(ada, "GET", `/${id}`)).json()).toEqual({ file: "{}" });
    expect(await (await call(bo)).json()).toEqual({ templates: [] });
    expect([await status(bo, "GET", `/${id}`), await status(bo, "DELETE", `/${id}`), await status(ada, "DELETE", `/${id}`), await status(ada, "GET", `/${id}`)]).toEqual([404, 404, 204, 404]);
  });

  it("AC-1: takes a large file, and refuses one past the limit or without sense", async () => {
    expect(await status(ada, "POST", "", { name: "Large", file: '"'.repeat(MAX_TEMPLATE_LENGTH - 100) })).toBe(201);
    expect(await status(ada, "POST", "", { name: "Too large", file: "x".repeat(MAX_TEMPLATE_LENGTH + 1) })).toBe(400);
    expect(await status(ada, "POST", "", { name: "Far too large", file: "x".repeat(2 * MAX_TEMPLATE_LENGTH + 1) })).toBe(413);
    for (const body of [{ name: " ", file: "{}" }, { name: "a", file: "" }, { name: "a", file: "\0" }, { name: "a", file: "{}", more: 1 }]) expect(await status(ada, "POST", "", body)).toBe(400);
    expect(await status(ada, "POST", "", {}, { "Content-Type": "text/plain" })).toBe(415);
  });

  it("AC-1: refuses other methods, agents, and other pages, and counts requests", async () => {
    const id = `/${randomUUID()}`;
    await harness.admit(ada);
    const { token } = await harness.issue(ada, "write");
    expect([await status(ada, "PUT"), await status(ada, "DELETE"), await status(ada, "POST", id, {})]).toEqual([405, 405, 405]);
    expect([await status(token), await status("x"), await status(ada, "GET", "", undefined, { Origin: "http://evil.test" }), await status(ada, "GET", "/one")]).toEqual([401, 401, 403, 404]);
    expect(await status(ada, "OPTIONS", id)).toBe(204);
    for (let i = 0; i < MAX_TEMPLATES; i++) await call(ada, "POST", "", { name: "One", file: "{}" });
    expect(await status(ada, "POST", "", { name: "One", file: "{}" })).toBe(409);
    const answers = await Promise.all(Array.from({ length: 125 }, () => status(ada)));
    expect(answers).toContain(429);
  });

  it("AC-1: says 503 while the records are out of reach", async () => {
    const down: TemplateStore = { list: () => Promise.reject(new Error("down")), add: () => Promise.reject(new Error("down")), file: () => Promise.reject(new Error("down")), remove: () => Promise.reject(new Error("down")) };
    const other = await startAgentHarness({ store: { ...createFlakyStore().store, templates: down } });
    const token = await other.issuer.token("user-ada");
    const ask = async (path: string, method: string) => (await fetch(`${other.base}/api/v1/templates${path}`, { method, headers: { Authorization: `Bearer ${token}` } })).status;
    expect([await ask("", "GET"), await ask(`/${randomUUID()}`, "GET"), await ask(`/${randomUUID()}`, "DELETE")]).toEqual([503, 503, 503]);
    await other.close();
  });
});
