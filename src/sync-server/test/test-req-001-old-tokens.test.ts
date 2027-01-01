import { afterEach, describe, expect, it } from "vitest";
import { newTokenRecord, tokenRequest } from "../src/agent-tokens.ts";
import { KEPT_TOKEN_MS } from "../src/token-store.ts";
import { startAgentHarness, type AgentHarness } from "./agent-harness.ts";
import { createFlakyStore } from "./flaky-store.ts";

const DAY_MS = 86_400_000;
let harness: AgentHarness | undefined;
afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

describe("0000157 req-001-old-tokens: old records go, and callers without a place stay out", () => {
  it("AC-1: a server that starts deletes the records past their time, and keeps the others", async () => {
    const { store } = createFlakyStore();
    const madeAt = (ms: number) => newTokenRecord("user-ada", tokenRequest.parse({ name: "agent", boards: ["alpha"], access: "read", expiresInDays: 1 }), new Date(Date.now() - ms));
    const [old, kept] = [madeAt(KEPT_TOKEN_MS + 2 * DAY_MS), madeAt(KEPT_TOKEN_MS)];
    await store.agentTokens?.create(old);
    await store.agentTokens?.create(kept);
    harness = await startAgentHarness({ store });
    expect((await store.agentTokens?.list("user-ada"))?.map(({ id }) => id)).toEqual([kept.id]);
  });

  it("AC-1: a token whose record is gone opens nothing", async () => {
    const { store } = createFlakyStore();
    harness = await startAgentHarness({ store });
    const ada = await harness.issuer.token("user-ada");
    const { token } = await harness.issue(ada, "read");
    const read = async () => (await fetch(`${harness?.base}/api/v1/boards/alpha/items`, { headers: { Authorization: `Bearer ${token}` } })).status;
    expect(await read()).toBe(200);
    await store.agentTokens?.forgetExpired(new Date(Date.now() + 100 * DAY_MS));
    expect(await read()).toBe(401);
  });

  it("0000102: a page of another origin reads no board with an agent token", async () => {
    harness = await startAgentHarness();
    const { token } = await harness.issue(await harness.issuer.token("user-ada"), "read");
    const response = await fetch(`${harness.base}/api/v1/boards/alpha/items`, { headers: { Authorization: `Bearer ${token}`, Origin: "https://evil.example" } });
    expect([response.status, await response.json()]).toEqual([403, { error: "origin-not-allowed" }]);
  });

  it("0000102: a sign-in token that names nobody opens nothing", async () => {
    harness = await startAgentHarness();
    const nobody = await harness.issuer.token("");
    const response = await fetch(`${harness.base}/api/v1/agent-tokens`, { headers: { Authorization: `Bearer ${nobody}` } });
    expect(response.status).toBe(401);
  });
});
