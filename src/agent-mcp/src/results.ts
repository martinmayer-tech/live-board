import * as z from "zod";
import { BOARD_ID_PATTERN } from "board-model";

// The shape follows the limit in src/sync-server/docs/openapi.yaml.
export const boardId = z.string().regex(BOARD_ID_PATTERN).describe("Board id, for example `alpha`");

export interface ToolResult {
  [key: string]: unknown;
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

export function ok(value: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

export function refused(code: string, detail?: string): ToolResult {
  return { content: [{ type: "text", text: `Error: ${code}${detail === undefined ? "" : ` (${detail})`}` }], isError: true };
}
