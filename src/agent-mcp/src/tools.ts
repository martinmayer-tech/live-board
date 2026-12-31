import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";
import { COLOUR_PATTERN, ID_PATTERN, MAX_SIZE, MAX_TEXT_LENGTH, MIN_SIZE, POSITION_LIMIT } from "board-model";
import { registerItemTools } from "./item-tools.ts";
import { boardId, ok, refused, type ToolResult } from "./results.ts";
import { BoardApiError, type BoardClient } from "./board-client.ts";

export const SERVER_NAME = "agent-mcp";
export const SERVER_VERSION = "0.2.0";

// The shapes follow the limits in src/sync-server/docs/openapi.yaml, so bad input never reaches the API.
const noteId = z.string().regex(ID_PATTERN).describe("Note id from list_notes");
const position = z.number().min(-POSITION_LIMIT).max(POSITION_LIMIT);
const size = z.number().min(MIN_SIZE).max(MAX_SIZE);
// The server counts UTF-16 code units, as `max` does (ADR-0044).
const text = z.string().max(MAX_TEXT_LENGTH).describe("Note text, at most 2,000 UTF-16 code units. An emoji counts as 2");
const colour = z.string().regex(COLOUR_PATTERN);

/** Counts running tool calls, so the process can wait for them before it exits (ADR-0034). */
export interface CallTracker {
  track<T>(call: Promise<T>): Promise<T>;
  /** Resolves once no call runs. */
  idle(): Promise<void>;
}

export function createCallTracker(): CallTracker {
  let running = 0;
  const waiting: Array<() => void> = [];
  return {
    async track(call) {
      running++;
      try {
        return await call;
      } finally {
        running--;
        if (running === 0) for (const resolve of waiting.splice(0)) resolve();
      }
    },
    idle() {
      return running === 0 ? Promise.resolve() : new Promise((resolve) => waiting.push(resolve));
    },
  };
}

/** Runs one call and turns an API refusal into a tool error with the server's code. */
async function attempt(call: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return ok(await call());
  } catch (error) {
    if (error instanceof BoardApiError) return refused(error.code, error.detail);
    return refused("internal-error");
  }
}

/** Builds the MCP server with the note tools of ADR-0024, and the tools for every object of ADR-0122. */
export function createBoardMcpServer(client: BoardClient, calls: CallTracker = createCallTracker()): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  const run = (call: () => Promise<unknown>) => calls.track(attempt(call));

  server.registerTool(
    "list_notes",
    {
      description: "List every note on a board that the agent token covers.",
      inputSchema: { boardId },
      annotations: { readOnlyHint: true },
    },
    ({ boardId }) => run(async () => ({ notes: await client.listNotes(boardId) })),
  );

  server.registerTool(
    "add_note",
    {
      description: "Add a note to a board. Needs a write token.",
      inputSchema: { boardId, x: position, y: position, w: size.optional(), h: size.optional(), text: text.optional(), colour: colour.optional() },
    },
    ({ boardId, ...note }) => run(async () => ({ note: await client.createNote(boardId, note) })),
  );

  server.registerTool(
    "update_note",
    {
      description: "Change a note's text, its position, or both. Give x and y together. Needs a write token.",
      inputSchema: { boardId, noteId, text: text.optional(), x: position.optional(), y: position.optional() },
    },
    ({ boardId, noteId, ...change }) => {
      const moves = change.x !== undefined || change.y !== undefined;
      if (moves && (change.x === undefined || change.y === undefined)) return Promise.resolve(refused("x-and-y-together"));
      if (!moves && change.text === undefined) return Promise.resolve(refused("nothing-to-change"));
      return run(async () => ({ note: await client.updateNote(boardId, noteId, change) }));
    },
  );

  server.registerTool(
    "delete_note",
    {
      description: "Delete a note from a board. Needs a write token.",
      inputSchema: { boardId, noteId },
      annotations: { destructiveHint: true },
    },
    ({ boardId, noteId }) =>
      run(async () => {
        await client.deleteNote(boardId, noteId);
        return { deleted: noteId };
      }),
  );

  registerItemTools(server, client, run);
  return server;
}
