import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "pino";
import { BOARD_ID } from "board-model";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable, type ConnectionUser, type TokenCheck } from "./auth.ts";
import { tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, readBody, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import { canWrite, type BoardRole } from "./membership.ts";
import { MAX_PICTURE_BYTES, pictureId, pictureType, type PictureStore } from "./pictures.ts";

const PATH = new RegExp(`^/api/v1/boards/(${BOARD_ID})/pictures(?:/([A-Za-z0-9_-]{43}))?$`);

export interface PictureRouteOptions {
  pictures: PictureStore;
  /** Takes the token of a person or a guest. */
  checkVisitor: TokenCheck;
  /** Undefined with auth off. Then everyone may read and add, as they may on the board itself. */
  roleOf: ((documentName: string, user: ConnectionUser) => Promise<BoardRole | null>) | undefined;
  allowedOrigins: ReadonlySet<string>;
  /** False for a person past their cap of requests. */
  allowRequest(user: ConnectionUser, method: "GET" | "POST"): boolean;
  logger: Logger;
}

/** Turns a storage failure into 503, so the page can say that it may work later. */
const stored = <T>(work: Promise<T>): Promise<T> => work.catch(() => refuseCheck(new AuthUnavailable()));

/** Takes and serves the pictures of a board, for its members only (ADR-0120). Returns false for any other path. */
export async function handlePictureRoute(request: IncomingMessage, response: ServerResponse, options: PictureRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const [documentName, id] = [`board:${match[1]}`, match[2]];
  const { pictures } = options;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (request.method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    const method = id === undefined ? "POST" : "GET";
    if (request.method !== method) throw new RouteError(405, "method-not-allowed");
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const user = await options.checkVisitor(token).catch(refuseCheck);
    if (options.roleOf) {
      if (!options.allowRequest(user, method)) throw tooManyRequests();
      // It never claims a board. Only an open page does.
      const role = await stored(options.roleOf(documentName, user));
      if (role === null) throw new RouteError(403, "not-a-member");
      if (!canWrite(role) && method === "POST") throw new RouteError(403, "read-only");
    }
    if (id === undefined) {
      const bytes = await readBody(request, MAX_PICTURE_BYTES, 2 * MAX_PICTURE_BYTES);
      const type = pictureType(bytes);
      if (type === undefined) throw new RouteError(415, "unsupported-media-type");
      const added = pictureId(bytes);
      if (!(await stored(pictures.add(documentName, added, { type, bytes })))) throw new RouteError(409, "too-many-pictures");
      send(response, 201, { id: added });
      return true;
    }
    const picture = await stored(pictures.get(documentName, id));
    if (!picture) throw new RouteError(404, "not-found");
    response.writeHead(200, {
      "Content-Type": picture.type,
      "Content-Length": picture.bytes.length,
      // The id is the hash of the bytes, so a copy in the browser of this person never goes stale.
      "Cache-Control": "private, max-age=31536000, immutable",
      // Nobody can open the address as a page, and no browser may guess another type.
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    response.end(picture.bytes);
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      options.logger.error({ err }, "picture route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}
