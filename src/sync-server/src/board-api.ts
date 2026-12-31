import { z } from "zod";
import { COLOUR_PATTERN, MAX_SIZE, MAX_TEXT_LENGTH, MIN_SIZE, POSITION_LIMIT, BOARD_ID, ITEM_ID } from "board-model";

const BOARD_ROUTE = new RegExp(`^/api/v1/boards/(${BOARD_ID})/(notes|events)(?:/(${ITEM_ID}))?$`);

export type BoardRoute =
  | { kind: "notes"; boardId: string }
  | { kind: "note"; boardId: string; noteId: string }
  | { kind: "events"; boardId: string };

/** Matches the agent board routes (ADR-0023). Any other path returns null. */
export function matchBoardRoute(path: string): BoardRoute | null {
  const match = BOARD_ROUTE.exec(path);
  if (!match) return null;
  const [, boardId = "", kind, noteId] = match;
  if (kind === "events") return noteId === undefined ? { kind: "events", boardId } : null;
  return noteId === undefined ? { kind: "notes", boardId } : { kind: "note", boardId, noteId };
}

// board-model checks each value again when it writes.
const position = z.number().finite().min(-POSITION_LIMIT).max(POSITION_LIMIT);
const size = z.number().finite().min(MIN_SIZE).max(MAX_SIZE);
const text = z.string().max(MAX_TEXT_LENGTH);

export const newNoteRequest = z
  .object({
    x: position,
    y: position,
    w: size.optional(),
    h: size.optional(),
    text: text.optional(),
    colour: z.string().regex(COLOUR_PATTERN).optional(),
  })
  .strict();

/** A change sets the text, the position, or both. A position needs both `x` and `y`. */
export const noteChange = z
  .object({ text: text.optional(), x: position.optional(), y: position.optional() })
  .strict()
  .refine((change) => (change.x === undefined) === (change.y === undefined), "x and y go together")
  .refine((change) => change.text !== undefined || change.x !== undefined, "a change needs a field");

export type NewNoteRequest = z.infer<typeof newNoteRequest>;
export type NoteChange = z.infer<typeof noteChange>;

/** Allows at most `limit` calls per key in each fixed window of `windowMs`. */
export function createKeyRateCap(limit: number, windowMs = 1000, now: () => number = Date.now): (key: string) => boolean {
  const windows = new Map<string, { start: number; count: number }>();
  return (key) => {
    const time = now();
    const window = windows.get(key);
    if (!window || time - window.start >= windowMs) {
      // Old windows go, so the map holds only keys seen in the last window.
      for (const [other, entry] of windows) if (time - entry.start >= windowMs) windows.delete(other);
      windows.set(key, { start: time, count: 1 });
      return true;
    }
    window.count += 1;
    return window.count <= limit;
  };
}
