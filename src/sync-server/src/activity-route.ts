import { BOARD_ID } from "board-model";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ActivityStore } from "./activity.ts";
import { pathOf, RouteError, send } from "./http.ts";
import type { FollowerStore } from "./notices.ts";
import { servePerson, stored, type PersonRouteOptions } from "./person-route.ts";

const PATH = new RegExp(`^/api/v1/boards/(${BOARD_ID})/(?:(activity)|follow)$`);

export interface ActivityRouteOptions extends PersonRouteOptions {
  activity: ActivityStore;
  followers: FollowerStore;
}

/** Serves who did what on a board, and who follows it (ADR-0148). Returns false for any other path. */
export async function handleActivityRoute(request: IncomingMessage, response: ServerResponse, options: ActivityRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const board = `board:${match[1]}`;
  const { activity, followers } = options;
  return servePerson(request, response, options, match[2] ? ["GET"] : ["GET", "POST", "DELETE"], async ({ person: { userId }, members, method }) => {
    // A person who left the board may still stop to follow it.
    if (method !== "DELETE" && !(await stored(members.role(board, userId)))) throw new RouteError(403, "not-a-member");
    if (match[2]) {
      const stretches = await stored(activity.list(board));
      return send(response, 200, { activity: stretches.map(({ id, userId: by, name, added, changed, deleted, items, startedAt, endedAt }) => ({ id, userId: by, name, added, changed, deleted, items, startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString() })) });
    }
    if (method === "GET") return send(response, 200, { following: await stored(followers.has(board, userId)) });
    await stored(followers.set(board, userId, method === "POST"));
    send(response, 204);
  });
}
