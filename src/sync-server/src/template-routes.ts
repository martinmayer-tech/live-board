import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { visibleName } from "board-model";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable } from "./auth.ts";
import type { BoardListOptions } from "./board-list-route.ts";
import { tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, readJson, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import { MAX_TEMPLATE_LENGTH, type TemplateStore } from "./templates.ts";

const PATH = /^\/api\/v1\/templates(?:\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}))?$/;
/** JSON inside JSON escapes each quote, and a letter can take several bytes. */
const MAX_BODY_BYTES = 2 * MAX_TEMPLATE_LENGTH;

const newTemplate = z
  .object({
    name: z.string().transform((name) => visibleName(name).trim()).refine((name) => name !== ""),
    // PostgreSQL holds no NUL in text. The page checks the rest when it reads the file, as for any board file.
    file: z.string().min(1).max(MAX_TEMPLATE_LENGTH).refine((file) => !file.includes("\0")),
  })
  .strict();

export interface TemplateRouteOptions extends BoardListOptions {
  templates: TemplateStore;
}

/** Lists, reads, adds, and deletes the templates of a signed-in person (ADR-0139). Returns false for any other path. */
export async function handleTemplateRoute(request: IncomingMessage, response: ServerResponse, options: TemplateRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const id = match[1];
  const { templates, logger } = options;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (request.method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    const { method = "" } = request;
    if (!(id === undefined ? ["GET", "POST"] : ["GET", "DELETE"]).includes(method)) throw new RouteError(405, "method-not-allowed");
    if (!options.members) throw new RouteError(503, "membership-off");
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const { userId } = await options.checkPerson(token).catch(refuseCheck);
    if (!options.allowRequest(userId)) throw tooManyRequests();
    const stored = <T>(work: Promise<T>): Promise<T> => work.catch(() => refuseCheck(new AuthUnavailable()));
    if (method === "POST") {
      const parsed = newTemplate.safeParse(await readJson(request, MAX_BODY_BYTES, 2 * MAX_BODY_BYTES));
      if (!parsed.success) throw new RouteError(400, "invalid-request");
      const added = randomUUID();
      if (!(await stored(templates.add(userId, added, parsed.data.name, parsed.data.file)))) throw new RouteError(409, "too-many-templates");
      send(response, 201, { id: added, name: parsed.data.name });
    } else if (id === undefined) {
      const own = await stored(templates.list(userId));
      send(response, 200, { templates: own.map(({ id: ownId, name, createdAt }) => ({ id: ownId, name, createdAt: createdAt.toISOString() })) });
    } else if (method === "GET") {
      const file = await stored(templates.file(userId, id));
      if (file === undefined) throw new RouteError(404, "not-found");
      send(response, 200, { file });
    } else {
      if (!(await stored(templates.remove(userId, id)))) throw new RouteError(404, "not-found");
      send(response, 204);
    }
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      logger.error({ err }, "template route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}
