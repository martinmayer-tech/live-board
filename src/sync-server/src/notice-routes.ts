import { BOARD_ID_PATTERN, ID_PATTERN } from "board-model";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable } from "./auth.ts";
import type { BoardListOptions } from "./board-list-route.ts";
import { tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import type { MailStore } from "./mail-people.ts";
import type { NoticeStore } from "./notices.ts";

const PATH = "/api/v1/notices";

export interface NoticeRouteOptions extends BoardListOptions {
  notices: NoticeStore;
  /** Learns the address of each person who reads their news. Undefined when the server sends no mail. */
  mail?: MailStore | undefined;
}

/** The board and the thread of a request to clear notices. A thread needs its board. */
function chosen(request: IncomingMessage): { board?: string; thread?: string } {
  const query = new URL(request.url ?? "/", "http://local").searchParams;
  const [board, thread] = [query.get("board"), query.get("thread")];
  if ((board !== null && !BOARD_ID_PATTERN.test(board)) || (thread !== null && (board === null || !ID_PATTERN.test(thread)))) throw new RouteError(400, "invalid-request");
  return { ...(board === null ? {} : { board: `board:${board}` }), ...(thread === null ? {} : { thread }) };
}

/** Lists and clears the comments that a signed-in person hasn't seen yet (ADR-0137). Returns false for any other path. */
export async function handleNoticeRoute(request: IncomingMessage, response: ServerResponse, options: NoticeRouteOptions): Promise<boolean> {
  if (pathOf(request) !== PATH) return false;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (request.method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    if (request.method !== "GET" && request.method !== "DELETE") throw new RouteError(405, "method-not-allowed");
    const { members, notices } = options;
    if (!members) throw new RouteError(503, "membership-off");
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const { userId, email } = await options.checkPerson(token).catch(refuseCheck);
    if (!options.allowRequest(userId)) throw tooManyRequests();
    const unavailable = () => refuseCheck(new AuthUnavailable());
    if (request.method === "DELETE") {
      const { board, thread } = chosen(request);
      await notices.clear(userId, board, thread).catch(unavailable);
      send(response, 204);
      return true;
    }
    await options.mail?.seen(userId, email).catch(unavailable);
    const all = await notices.list(userId).catch(unavailable);
    const names = [...new Set(all.map(({ board }) => board))];
    // A person who left a board, or whose board is gone, hears no more of it.
    const roles = await members.rolesOf(userId, names).catch(unavailable);
    const summaries = await options.summaries(names).catch(unavailable);
    send(response, 200, {
      notices: all
        .filter(({ board }) => roles.has(board))
        .map(({ board, thread, message, kind, author, words, createdAt }) => ({ board: board.slice("board:".length), title: summaries.get(board)?.title ?? "", thread, message, kind, author, words, at: createdAt.toISOString() })),
    });
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      options.logger.error({ err }, "notice route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}
