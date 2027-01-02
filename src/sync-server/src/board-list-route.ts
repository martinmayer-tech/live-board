import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "pino";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable, type TokenCheck } from "./auth.ts";
import { tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import type { MembershipStore } from "./membership.ts";
import type { SpaceStore, StarStore } from "./spaces.ts";
import type { BoardSummary } from "./storage.ts";

const PATH = "/api/v1/boards";

export interface BoardListOptions {
  /** Undefined with auth off. The route then answers 503, since nobody owns a board. */
  members: MembershipStore | undefined;
  checkPerson: TokenCheck;
  allowedOrigins: ReadonlySet<string>;
  allowRequest(userId: string): boolean;
  summaries(names: readonly string[]): Promise<Map<string, BoardSummary>>;
  logger: Logger;
  /** What the home page shows beside each board (ADR-0147). */
  stars?: StarStore | undefined;
  spaces?: SpaceStore | undefined;
}

/** Lists the boards of a signed-in person, the last changed first (ADR-0121). Returns false for any other path. */
export async function handleBoardListRoute(request: IncomingMessage, response: ServerResponse, options: BoardListOptions): Promise<boolean> {
  if (pathOf(request) !== PATH) return false;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (request.method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    if (request.method !== "GET") throw new RouteError(405, "method-not-allowed");
    const { members } = options;
    if (!members) throw new RouteError(503, "membership-off");
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const { userId } = await options.checkPerson(token).catch(refuseCheck);
    if (!options.allowRequest(userId)) throw tooManyRequests();
    const unavailable = () => refuseCheck(new AuthUnavailable());
    const own = await members.boardsOf(userId).catch(unavailable);
    const [summaries, stars, placed, owners] = await Promise.all([
      options.summaries(own.map(({ board }) => board)),
      options.stars?.of(userId),
      options.spaces?.boardsFor(userId),
      members.ownersOf(own.map(({ board }) => board)),
    ]).catch(unavailable);
    const boards = own.map(({ board, role, space: via }) => {
      const summary = summaries.get(board);
      const space = placed?.get(board);
      return {
        id: board.slice("board:".length),
        role,
        owner: owners.get(board) ?? "",
        // Nobody wrote on a board without a summary yet.
        title: summary?.title ?? "",
        updatedAt: summary?.updatedAt.toISOString() ?? null,
        ...(stars?.has(board) && { starred: true }),
        ...(space !== undefined && { space }),
        // Such a person has no role of their own to give up.
        ...(via !== undefined && { viaSpace: true }),
        ...(summary?.sketch && { sketch: summary.sketch }),
      };
    });
    boards.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    send(response, 200, { boards });
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      options.logger.error({ err }, "board list failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}
