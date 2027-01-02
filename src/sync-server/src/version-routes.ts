import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "pino";
import { z } from "zod";
import { BOARD_ID, visibleName } from "board-model";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable, type TokenCheck } from "./auth.ts";
import { parse, tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import { canWrite, type MembershipStore } from "./membership.ts";
import type { BoardVersion, VersionStore } from "./versions.ts";

const PATH = new RegExp(`^/api/v1/boards/(${BOARD_ID})/versions(?:/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}))?$`);

const versionName = z.string().transform((name) => visibleName(name).trim());
const newVersion = z.object({ name: versionName.default("") }).strict();
const nameChange = z.object({ name: versionName.refine((name) => name !== "") }).strict();

export interface VersionRouteOptions {
  /** Undefined for a store that predates versions. Every route then answers 503. */
  versions: VersionStore | undefined;
  /** Undefined with auth off. Then everyone may do what a member may, as on the board itself. */
  members: MembershipStore | undefined;
  checkPerson: TokenCheck;
  allowedOrigins: ReadonlySet<string>;
  /** False for a person past their cap of requests. */
  allowRequest(userId: string): boolean;
  /** The state of a board now, or null for one without any. */
  current(documentName: string): Promise<Uint8Array | null>;
  logger: Logger;
}

const stored = <T>(work: Promise<T>): Promise<T> => work.catch(() => refuseCheck(new AuthUnavailable()));

/** Lists, reads, adds, names, and deletes the versions of a board, for its members only (ADR-0133). Returns false for any other path. */
export async function handleVersionRoute(request: IncomingMessage, response: ServerResponse, options: VersionRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const [documentName, id] = [`board:${match[1]}`, match[2]];
  const { members, versions, logger } = options;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (request.method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    const { method = "" } = request;
    if (!["GET", "POST", "DELETE"].includes(method) || (method === "DELETE" && id === undefined)) throw new RouteError(405, "method-not-allowed");
    if (!versions) throw new RouteError(503, "versions-off");
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const person = await options.checkPerson(token).catch(refuseCheck);
    let isOwner = true;
    if (members) {
      if (!options.allowRequest(person.userId)) throw tooManyRequests();
      // It never claims a board. Only an open page does.
      const role = await stored(members.role(documentName, person.userId));
      if (role === null) throw new RouteError(403, "not-a-member");
      if (!canWrite(role) && method !== "GET") throw new RouteError(403, "read-only");
      isOwner = role === "owner";
    }
    const log = (action: string, versionId: string) => logger.info({ userId: person.userId, documentName, action, versionId }, "board versions");
    const seen = ({ id: versionId, name, author, authorId, createdAt }: BoardVersion) => ({
      id: versionId,
      name,
      author,
      createdAt: createdAt.toISOString(),
      canDelete: name !== "" && (isOwner || authorId === person.userId),
    });
    if (id === undefined) {
      if (method === "GET") {
        send(response, 200, { versions: (await stored(versions.list(documentName))).map(seen) });
        return true;
      }
      const { name } = await parse(request, newVersion);
      const state = await stored(options.current(documentName));
      if (!state) throw new RouteError(404, "not-found");
      const added = await stored(versions.add(documentName, state, name, person));
      if (added === "full") throw new RouteError(409, "too-many-versions");
      log("add", added.id);
      send(response, 201, seen(added));
    } else if (method === "GET") {
      const state = await stored(versions.state(documentName, id));
      if (!state) throw new RouteError(404, "not-found");
      response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": state.byteLength, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      response.end(state);
    } else if (method === "POST") {
      const { name } = await parse(request, nameChange);
      const result = await stored(versions.rename(documentName, id, name, person));
      if (result === "full") throw new RouteError(409, "too-many-versions");
      if (result === "not-found") throw new RouteError(404, result);
      log("name", id);
      send(response, 204);
    } else {
      if (!(await stored(versions.remove(documentName, id, isOwner ? undefined : person.userId)))) throw new RouteError(404, "not-found");
      log("delete", id);
      send(response, 204);
    }
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      logger.error({ err }, "version route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}
