import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { BOARD_ID, placesOf } from "board-model";
import { pathOf, readJson, RouteError, send } from "./http.ts";
import { servePerson, stored, type PersonRouteOptions } from "./person-route.ts";
import type { StarStore } from "./spaces.ts";
import type { BoardSummary, BoardWords } from "./storage.ts";

const PATH = new RegExp(`^/api/v1/(?:(search)|(bin)(?:/(${BOARD_ID}))?|boards/(${BOARD_ID})/star)$`);
const MAX_BODY_BYTES = 4096;
/** The most boards in the answer to a search, and the most places on each. */
const MAX_FOUND = 30;
const MAX_PLACES = 3;

const searching = z.object({ words: z.string().trim().min(1).max(200) }).strict();

export interface ShelfRouteOptions extends PersonRouteOptions {
  stars: StarStore;
  summaries(names: readonly string[]): Promise<Map<string, BoardSummary>>;
  search(names: readonly string[], words: readonly string[], limit: number): Promise<BoardWords[]>;
  /** How long a deleted board stays in the bin. */
  keptMs: number;
}

const idOf = (name: string): string => name.slice("board:".length);

/** Serves the stars, the bin, and the search over the boards of a person (ADR-0147). Returns false for any other path. */
export async function handleShelfRoute(request: IncomingMessage, response: ServerResponse, options: ShelfRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const [, search, bin, binned, starred] = match;
  const methods = search ? ["POST"] : bin ? [binned === undefined ? "GET" : "POST"] : ["POST", "DELETE"];
  return servePerson(request, response, options, methods, async ({ person: { userId }, members, method }) => {
    if (starred !== undefined) {
      const board = `board:${starred}`;
      if (method === "POST" && !(await stored(members.role(board, userId)))) throw new RouteError(403, "not-a-member");
      await stored(options.stars.set(userId, board, method === "POST"));
      return send(response, 204);
    }
    if (binned !== undefined) {
      const result = await stored(members.restore(`board:${binned}`, userId));
      if (result === "too-many-boards") throw new RouteError(409, result);
      if (!result) throw new RouteError(404, "not-found");
      options.logger.info({ userId, documentName: `board:${binned}`, action: "restore-board" }, "board members");
      return send(response, 204);
    }
    if (bin) {
      const gone = await stored(members.deletedBy(userId));
      const summaries = await stored(options.summaries(gone.map(({ board }) => board)));
      const boards = gone.map(({ board, deletedAt }) => ({
        id: idOf(board),
        title: summaries.get(board)?.title ?? "",
        deletedAt: deletedAt.toISOString(),
        endsAt: new Date(deletedAt.getTime() + options.keptMs).toISOString(),
      }));
      return send(response, 200, { boards });
    }
    // The words travel in the body, so no log of a proxy holds them.
    const parsed = searching.safeParse(await readJson(request, MAX_BODY_BYTES));
    if (!parsed.success) throw new RouteError(400, "invalid-request");
    const words = [...new Set(parsed.data.words.toLowerCase().split(/\s+/))].slice(0, 10);
    const own = await stored(members.boardsOf(userId));
    const found = await stored(options.search(own.map(({ board }) => board), words, MAX_FOUND));
    send(response, 200, { boards: found.map((board) => ({ id: idOf(board.name), title: board.title, places: placesOf(board, words, MAX_PLACES) })) });
  });
}
