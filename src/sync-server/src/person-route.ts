import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "pino";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable, type ConnectionUser, type TokenCheck } from "./auth.ts";
import { tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import type { MembershipStore } from "./membership.ts";

export interface PersonRouteOptions {
  /** Undefined with auth off. Each route then answers 503, since nobody owns anything. */
  members: MembershipStore | undefined;
  checkPerson: TokenCheck;
  allowedOrigins: ReadonlySet<string>;
  /** False for a person past their cap of reads or of changes. */
  allowRequest(userId: string, changes: boolean): boolean;
  logger: Logger;
}

/** What a route gets once the person is known. */
export interface PersonCall {
  person: ConnectionUser;
  members: MembershipStore;
  method: string;
}

/** Turns a failed store call into 503, as a failed token check does (ADR-0041). */
export const stored = <T>(call: Promise<T>): Promise<T> => call.catch(() => refuseCheck(new AuthUnavailable()));

/** Checks the page and the person, runs the work, and turns each refusal into its answer. */
export async function servePerson(
  request: IncomingMessage,
  response: ServerResponse,
  options: PersonRouteOptions,
  methods: readonly string[],
  work: (call: PersonCall) => Promise<void>,
): Promise<true> {
  try {
    allowPage(request, response, options.allowedOrigins);
    if (request.method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    const { method = "" } = request;
    if (!methods.includes(method)) throw new RouteError(405, "method-not-allowed");
    const { members } = options;
    if (!members) throw new RouteError(503, "membership-off");
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const person = await options.checkPerson(token).catch(refuseCheck);
    if (!options.allowRequest(person.userId, method !== "GET")) throw tooManyRequests();
    await work({ person, members, method });
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      options.logger.error({ err }, "route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}
