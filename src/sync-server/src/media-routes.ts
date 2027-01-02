import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "pino";
import { BOARD_ID } from "board-model";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable, type ConnectionUser, type TokenCheck } from "./auth.ts";
import { tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, readBody, readJson, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import type { LinkPreviews } from "./link-preview.ts";
import { MAX_MEDIA_BYTES, MEDIA_PART_BYTES, mediaType, partsOf, type MediaStore } from "./media.ts";
import { canWrite, type BoardRole } from "./membership.ts";

const PATH = new RegExp(`^/api/v1/boards/(${BOARD_ID})/(?:(previews)|media(?:/([A-Za-z0-9_-]{43})(?:/(\\d{1,3}))?)?)$`);
const ID = /^[A-Za-z0-9_-]{43}$/;
const MAX_JSON_BYTES = 4 * 1024;

export interface MediaRouteOptions {
  media: MediaStore;
  /** Undefined when the operator turned previews off. */
  previews: LinkPreviews | undefined;
  /** Takes the token of a person or a guest. */
  checkVisitor: TokenCheck;
  /** Undefined with auth off. Then everyone may read and add, as they may on the board itself. */
  roleOf: ((documentName: string, user: ConnectionUser) => Promise<BoardRole | null>) | undefined;
  allowedOrigins: ReadonlySet<string>;
  /** False for a person past their cap of requests. */
  allowRequest(user: ConnectionUser, kind: "read" | "change" | "preview"): boolean;
  logger: Logger;
}

const stored = <T>(work: Promise<T>): Promise<T> => work.catch(() => refuseCheck(new AuthUnavailable()));

/** Takes and serves the media files of a board in parts, and reads the page behind a link (ADR-0153). Returns false for any other path. */
export async function handleMediaRoute(request: IncomingMessage, response: ServerResponse, options: MediaRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const [, boardId, preview, id, number] = match;
  const documentName = `board:${boardId}`;
  const { media, previews } = options;
  const { method = "" } = request;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    const allowed = id === undefined ? ["POST"] : number === undefined ? ["GET", "DELETE"] : ["GET", "POST"];
    if (!allowed.includes(method)) throw new RouteError(405, "method-not-allowed");
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const user = await options.checkVisitor(token).catch(refuseCheck);
    if (!options.allowRequest(user, preview ? "preview" : method === "GET" ? "read" : "change")) throw tooManyRequests();
    if (options.roleOf) {
      const role = await stored(options.roleOf(documentName, user));
      if (role === null) throw new RouteError(403, "not-a-member");
      if (method !== "GET" && !canWrite(role)) throw new RouteError(403, "read-only");
    }
    if (preview) {
      if (!previews) throw new RouteError(503, "previews-off");
      const { url } = ((await readJson(request, MAX_JSON_BYTES)) ?? {}) as { url?: unknown };
      send(response, 200, await previews.read(url, documentName));
    } else if (id === undefined) {
      const body = ((await readJson(request, MAX_JSON_BYTES)) ?? {}) as { id?: unknown; size?: unknown };
      const size = body.size as number;
      if (typeof body.id !== "string" || !ID.test(body.id) || !Number.isSafeInteger(size) || size < 1) throw new RouteError(400, "invalid-request");
      if (size > MAX_MEDIA_BYTES) throw new RouteError(413, "body-too-large");
      const answer = await stored(media.begin(documentName, body.id, size, user.userId));
      if (answer !== "begun") throw new RouteError(409, answer === "full" ? "too-many-files" : "already-there");
      send(response, 201, { parts: partsOf(size), partBytes: MEDIA_PART_BYTES });
    } else if (method === "DELETE") {
      if (!(await stored(media.cancel(documentName, id, user.userId)))) throw new RouteError(404, "not-found");
      send(response, 204);
    } else if (number === undefined) {
      const facts = await stored(media.facts(documentName, id));
      if (!facts) throw new RouteError(404, "not-found");
      send(response, 200, { ...facts, parts: partsOf(facts.size) });
    } else if (method === "POST") {
      const bytes = await readBody(request, MEDIA_PART_BYTES, 2 * MEDIA_PART_BYTES);
      const type = number === "0" ? mediaType(bytes) : undefined;
      if (number === "0" && type === undefined) throw new RouteError(415, "unsupported-media-type");
      const answer = await stored(media.addPart(documentName, id, Number(number), user.userId, bytes, type));
      if (answer === "not-found") throw new RouteError(404, "not-found");
      if (answer === "wrong") throw new RouteError(409, "wrong-part");
      send(response, 200, { done: answer === "done" });
    } else {
      const bytes = await stored(media.part(documentName, id, Number(number)));
      if (!bytes) throw new RouteError(404, "not-found");
      response.writeHead(200, {
        // A part alone is no file, so no browser may show it as one.
        "Content-Type": "application/octet-stream",
        "Content-Length": bytes.length,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      });
      response.end(bytes);
    }
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      options.logger.error({ err }, "media route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}
