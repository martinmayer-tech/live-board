import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "pino";
import { BOARD_ID, readTrack, walkTitle } from "board-model";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable, type ConnectionUser, type TokenCheck } from "./auth.ts";
import { tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, readBody, readJson, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import { canWrite, type BoardRole } from "./membership.ts";
import { MAX_SOUND_BYTES, soundType, type WalkStore } from "./walks.ts";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH = new RegExp(`^/api/v1/boards/(${BOARD_ID})/walks(?:/(${UUID})(/sound)?)?$`);
const MAX_TRACK_BYTES = 512 * 1024;

export interface WalkRouteOptions {
  walks: WalkStore;
  /** Takes the token of a person or a guest. */
  checkVisitor: TokenCheck;
  /** Undefined with auth off. Then everyone may do all of this, as on the board itself. */
  roleOf: ((documentName: string, user: ConnectionUser) => Promise<BoardRole | null>) | undefined;
  allowedOrigins: ReadonlySet<string>;
  /** False for a person past their cap of requests. */
  allowRequest(user: ConnectionUser, reads: boolean): boolean;
  logger: Logger;
}

const stored = <T>(work: Promise<T>): Promise<T> => work.catch(() => refuseCheck(new AuthUnavailable()));

/** Keeps and serves the recorded walks of a board (ADR-0146). Returns false for any other path. */
export async function handleWalkRoute(request: IncomingMessage, response: ServerResponse, options: WalkRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const [, boardId, id, sound] = match;
  const documentName = `board:${boardId}`;
  const { walks } = options;
  const { method = "" } = request;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    if (!(sound ? ["GET", "POST"] : id ? ["GET", "DELETE"] : ["GET", "POST"]).includes(method)) throw new RouteError(405, "method-not-allowed");
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const user = await options.checkVisitor(token).catch(refuseCheck);
    let role: BoardRole | null = "owner";
    if (options.roleOf) {
      if (!options.allowRequest(user, method === "GET")) throw tooManyRequests();
      role = await stored(options.roleOf(documentName, user));
      if (role === null) throw new RouteError(403, "not-a-member");
      if (method !== "GET" && !canWrite(role)) throw new RouteError(403, "read-only");
    }
    if (id === undefined) {
      if (method === "GET") {
        const list = await stored(walks.list(documentName));
        send(response, 200, { walks: list.map(({ authorId, createdAt, ...walk }) => ({ ...walk, createdAt: createdAt.toISOString(), mayDelete: role === "owner" || authorId === user.userId })) });
        return true;
      }
      const body = (await readJson(request, MAX_TRACK_BYTES, 2 * MAX_TRACK_BYTES)) as { title?: unknown; track?: unknown } | null;
      const title = typeof body?.title === "string" ? walkTitle(body.title) : "";
      const track = readTrack(body?.track);
      if (!title || !track) throw new RouteError(400, "invalid-request");
      const added = randomUUID();
      if (!(await stored(walks.add(documentName, { id: added, title, authorId: user.userId, author: user.name, ms: track.ms }, track)))) throw new RouteError(409, "too-many-walks");
      send(response, 201, { id: added });
    } else if (sound && method === "POST") {
      const bytes = await readBody(request, MAX_SOUND_BYTES, 2 * MAX_SOUND_BYTES);
      const type = soundType(bytes);
      if (type === undefined) throw new RouteError(415, "unsupported-media-type");
      if (!(await stored(walks.setSound(documentName, id, user.userId, { type, bytes })))) throw new RouteError(404, "not-found");
      send(response, 204);
    } else if (sound) {
      const found = await stored(walks.sound(documentName, id));
      if (!found) throw new RouteError(404, "not-found");
      response.writeHead(200, {
        "Content-Type": found.type,
        "Content-Length": found.bytes.length,
        "Cache-Control": "private, no-store",
        // Nobody can open the address as a page, and no browser may guess another type.
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      });
      response.end(found.bytes);
    } else if (method === "GET") {
      const track = await stored(walks.track(documentName, id));
      if (!track) throw new RouteError(404, "not-found");
      send(response, 200, { track });
    } else {
      if (!(await stored(walks.remove(documentName, id, role === "owner" ? undefined : user.userId)))) throw new RouteError(404, "not-found");
      send(response, 204);
    }
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      options.logger.error({ err }, "walk route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}
