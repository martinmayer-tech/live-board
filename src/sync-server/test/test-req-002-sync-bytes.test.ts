import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { createNote, listNotes } from "board-model";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import * as Y from "yjs";
import type { SyncServerOptions } from "../src/server.ts";
import { startAgentHarness, waitFor, type AgentHarness } from "./agent-harness.ts";

/** A page that may send updates by itself, so a test can repeat one. */
function openPage(h: AgentHarness, token: string) {
  const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://127.0.0.1:${h.server.port}`, WebSocketPolyfill: WebSocket });
  const closes: string[] = [];
  const document = new Y.Doc();
  const provider = new HocuspocusProvider({ name: "board:alpha", document, token, websocketProvider, onClose: ({ event }) => closes.push(event.reason) });
  provider.attach();
  return {
    document,
    provider,
    closes,
    close() {
      provider.destroy();
      websocketProvider.destroy();
    },
  };
}

describe("req-002-sync-bytes: the update bytes of one person", () => {
  let harness: AgentHarness | undefined;
  const pages: ReturnType<typeof openPage>[] = [];
  afterEach(async () => {
    for (const page of pages.splice(0)) page.close();
    await harness?.close();
  });

  const start = async (options: Partial<SyncServerOptions>, person = "ada") => {
    harness ??= await startAgentHarness(options);
    const token = await harness.issuer.token(person);
    await harness.admit(token);
    const page = openPage(harness, token);
    pages.push(page);
    await waitFor(() => page.provider.synced, 5000);
    return page;
  };

  afterEach(() => {
    harness = undefined;
  });

  it("AC-1: a person who sends the same board again and again loses the connection", async () => {
    const page = await start({ syncBytes: 20_000 });
    createNote(page.document, { x: 0, y: 0, text: "x".repeat(1900) });
    const again = Y.encodeStateAsUpdate(page.document);
    for (let i = 0; i < 9; i++) page.document.emit("update", [again, null, page.document, undefined as never]);
    expect(await waitFor(() => !page.provider.hasUnsyncedChanges, 5000)).toBe(true);
    expect(page.closes).toEqual([]);
    for (let i = 0; i < 4; i++) page.document.emit("update", [again, null, page.document, undefined as never]);
    expect(await waitFor(() => page.closes.includes("sync-rate-limited"), 5000)).toBe(true);
  });

  it("AC-2: another person on the board still edits", async () => {
    const page = await start({ syncBytes: 1000 });
    const other = await start({}, "bo");
    createNote(page.document, { x: 0, y: 0, text: "x".repeat(1900) });
    createNote(page.document, { x: 0, y: 0, text: "late" });
    expect(await waitFor(() => page.closes.includes("sync-rate-limited"), 5000)).toBe(true);
    createNote(other.document, { x: 0, y: 0, text: "bo" });
    expect(await waitFor(() => !other.provider.hasUnsyncedChanges, 5000)).toBe(true);
    expect(other.closes).toEqual([]);
    expect(listNotes(other.document).map((note) => note.text)).toContain("bo");
  });

  it("AC-3: a board at the size cap syncs eight times within the default", async () => {
    const page = await start({});
    page.document.transact(() => {
      for (let i = 0; i < 1900; i++) createNote(page.document, { x: i, y: 0, text: "x".repeat(1900) });
    });
    const again = Y.encodeStateAsUpdate(page.document);
    expect(again.byteLength).toBeGreaterThan(3_500_000);
    for (let i = 0; i < 7; i++) page.document.emit("update", [again, null, page.document, undefined as never]);
    expect(await waitFor(() => !page.provider.hasUnsyncedChanges, 20_000)).toBe(true);
    expect(page.closes).toEqual([]);
  }, 30_000);
});
