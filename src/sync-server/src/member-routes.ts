import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "pino";
import { z } from "zod";
import { BOARD_ID } from "board-model";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable, type TokenCheck } from "./auth.ts";
import { tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, readJson, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import { canWrite, hashInvite, INVITE_MS, newInviteCode, type BoardRole, type MembershipStore } from "./membership.ts";

const PATH = new RegExp(`^/api/v1/boards/(${BOARD_ID})(?:/(?:(members)(?:/([^/]+))?|(invites)))?$`);
const MAX_BODY_BYTES = 4096;

const givenRole = z.enum(["member", "commenter", "viewer"]);
const inviteRequest = z.object({ role: givenRole }).strict();
const roleRequest = z.object({ role: z.enum(["owner", "member", "commenter", "viewer"]) }).strict();
const joinRequest = z.object({ invite: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();

export interface MemberRouteOptions {
  /** Undefined with auth off. Every route then answers 503. */
  members: MembershipStore | undefined;
  checkPerson: TokenCheck;
  allowedOrigins: ReadonlySet<string>;
  /** False for a person past their cap of changes. */
  allowChange(userId: string): boolean;
  logger: Logger;
  /** Runs after a removal, so the server can close the person's open connections to the board. A repeated removal runs it again. */
  onRemove(documentName: string, userId: string): void;
  /** Runs after the owner deleted the board. */
  onDelete(documentName: string): Promise<void>;
  /** Runs after a member got another role, so their open pages join again with it. */
  onRoleChange(documentName: string, userId: string): void;
}

type MemberRoute = { kind: "board" | "members" | "invites"; documentName: string } | { kind: "member"; documentName: string; userId: string };

function matchMemberRoute(path: string): MemberRoute | null {
  const match = PATH.exec(path);
  if (!match) return null;
  const documentName = `board:${match[1]}`;
  if (match[4]) return { kind: "invites", documentName };
  if (!match[2]) return { kind: "board", documentName };
  if (match[3] === undefined) return { kind: "members", documentName };
  try {
    return { kind: "member", documentName, userId: decodeURIComponent(match[3]) };
  } catch {
    // A broken escape names no account.
    return null;
  }
}

/** Serves the members and invites of a board to signed-in people, and deletes a board for its owner (ADR-0093, ADR-0125). Returns false for any other path. */
export async function handleMemberRoute(request: IncomingMessage, response: ServerResponse, options: MemberRouteOptions): Promise<boolean> {
  const route = matchMemberRoute(pathOf(request));
  if (!route) return false;
  const { documentName } = route;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (request.method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    const members = options.members;
    if (!members) throw new RouteError(503, "membership-off");
    const token = bearer(request);
    // An agent token can't manage members. Only a person can.
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const person = await options.checkPerson(token).catch(refuseCheck);
    // Without a cap, one person who invites and removes in a loop could hold back the removals of others.
    if ((request.method === "POST" || request.method === "DELETE") && !options.allowChange(person.userId)) throw tooManyRequests();
    const log = (action: string, memberId?: string) =>
      options.logger.info({ userId: person.userId, documentName, action, ...(memberId === undefined ? {} : { memberId }) }, "board members");
    const needsRole = async (): Promise<BoardRole> => {
      const role = await stored(members.role(documentName, person.userId));
      if (!role) throw new RouteError(403, "not-a-member");
      return role;
    };
    const needsOwner = async () => {
      if ((await needsRole()) !== "owner") throw new RouteError(403, "not-owner");
    };

    if (route.kind === "members" && request.method === "GET") {
      const role = await needsRole();
      const list = await stored(members.list(documentName));
      send(response, 200, { role, members: list.map((member) => ({ ...member, addedAt: member.addedAt.toISOString() })) });
    } else if (route.kind === "members" && request.method === "POST") {
      const parsed = joinRequest.safeParse(await readJson(request, MAX_BODY_BYTES));
      if (!parsed.success) throw new RouteError(400, "invalid-request");
      const result = await stored(members.acceptInvite(documentName, hashInvite(parsed.data.invite), person));
      if (result === "invite-invalid") throw new RouteError(403, result);
      if (result === "board-full") throw new RouteError(409, result);
      log("join");
      send(response, 200, { role: result });
    } else if (route.kind === "member" && request.method === "POST") {
      await needsOwner();
      const parsed = roleRequest.safeParse(await readJson(request, MAX_BODY_BYTES));
      if (!parsed.success) throw new RouteError(400, "invalid-request");
      if (route.userId === person.userId) throw new RouteError(409, "owner-stays");
      const { role } = parsed.data;
      if (role === "owner") {
        const before = await stored(members.transfer(documentName, person.userId, route.userId));
        if (before === "not-owner") throw new RouteError(403, before);
        if (before === "not-found") throw new RouteError(404, before);
        if (before === "too-many-boards") throw new RouteError(409, before);
        log("transfer", route.userId);
        // The open pages of a viewer or commenter can't write yet, so they join again. The others can write before and after.
        if (!canWrite(before)) options.onRoleChange(documentName, route.userId);
        send(response, 204);
        return true;
      }
      if (!(await stored(members.setRole(documentName, route.userId, role)))) throw new RouteError(404, "not-found");
      log(`role-${role}`, route.userId);
      options.onRoleChange(documentName, route.userId);
      send(response, 204);
    } else if (route.kind === "board" && request.method === "DELETE") {
      await needsOwner();
      const former = await stored(members.deleteBoard(documentName, person.userId));
      // Another tab of the owner was first.
      if (!former) throw new RouteError(403, "not-a-member");
      log("delete-board");
      await options.onDelete(documentName);
      for (const userId of former) options.onRemove(documentName, userId);
      send(response, 204);
    } else if (route.kind === "member" && request.method === "DELETE") {
      const role = await needsRole();
      const leaves = route.userId === person.userId;
      if (role !== "owner" && !leaves) throw new RouteError(403, "not-owner");
      if (role === "owner" && leaves) throw new RouteError(409, "owner-stays");
      if (!(await stored(members.remove(documentName, route.userId)))) {
        // The database may have removed them earlier while its answer got lost, so their access still has to end.
        if ((await stored(members.role(documentName, route.userId))) === null) options.onRemove(documentName, route.userId);
        throw new RouteError(404, "not-found");
      }
      log(leaves ? "leave" : "remove", route.userId);
      // The space of the board may still let them in, with another role (ADR-0147).
      if ((await stored(members.role(documentName, route.userId))) === null) options.onRemove(documentName, route.userId);
      else options.onRoleChange(documentName, route.userId);
      send(response, 204);
    } else if (route.kind === "invites" && request.method === "POST") {
      await needsOwner();
      // A request with no body asks for an ordinary member, as before viewers existed.
      const parsed = request.headers["content-type"] === undefined ? undefined : inviteRequest.safeParse(await readJson(request, MAX_BODY_BYTES));
      if (parsed?.success === false) throw new RouteError(400, "invalid-request");
      const code = newInviteCode();
      const expiresAt = new Date(Date.now() + INVITE_MS);
      if (!(await stored(members.createInvite(documentName, hashInvite(code), expiresAt, parsed?.data?.role)))) throw new RouteError(409, "too-many-invites");
      log("invite");
      send(response, 201, { code, expiresAt: expiresAt.toISOString() });
    } else if (route.kind === "invites" && request.method === "DELETE") {
      await needsOwner();
      await stored(members.cancelInvites(documentName));
      log("cancel-invites");
      send(response, 204);
    } else {
      throw new RouteError(405, "method-not-allowed");
    }
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      options.logger.error({ err }, "member route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}

/** Turns a failed store call into 503, as a failed token check does (ADR-0041). */
async function stored<T>(call: Promise<T>): Promise<T> {
  return call.catch(() => refuseCheck(new AuthUnavailable()));
}
