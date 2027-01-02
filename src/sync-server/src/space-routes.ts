import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { BOARD_ID, visibleName } from "board-model";
import { pathOf, readJson, RouteError, send } from "./http.ts";
import { canWrite, hashInvite, INVITE_MS, newInviteCode } from "./membership.ts";
import { servePerson, stored, type PersonRouteOptions } from "./person-route.ts";
import type { SpaceStore } from "./spaces.ts";

export const SPACE_ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const PATH = new RegExp(`^/api/v1/spaces(?:/(${SPACE_ID})(?:/(?:(invites)|(members)(?:/([^/]+))?|boards/(${BOARD_ID})))?)?$`);
const MAX_BODY_BYTES = 4096;

const named = z.object({ name: z.string().transform((name) => visibleName(name).trim()).refine((name) => name !== "") }).strict();
const inviting = z.object({ role: z.enum(["member", "commenter", "viewer"]) }).strict();
const ranking = z.object({ role: z.enum(["owner", "member", "commenter", "viewer"]) }).strict();
const joining = z.object({ invite: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();

export interface SpaceRouteOptions extends PersonRouteOptions {
  spaces: SpaceStore;
  /** Runs after the people or the boards of a space changed, so the server checks its open connections. */
  onChange(): void;
}

/** Serves the spaces of signed-in people: their people, invites, and boards (ADR-0147). Returns false for any other path. */
export async function handleSpaceRoute(request: IncomingMessage, response: ServerResponse, options: SpaceRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const [, id, invites, people, coded, boardId] = match;
  const { spaces, logger } = options;
  const methods = id === undefined || (people && coded === undefined) ? ["GET", "POST"] : boardId !== undefined || invites || coded !== undefined ? ["POST", "DELETE"] : ["GET", "POST", "DELETE"];
  return servePerson(request, response, options, methods, async ({ person, members, method }) => {
    const { userId } = person;
    const body = async <T>(schema: z.ZodType<T>): Promise<T> => {
      const parsed = schema.safeParse(await readJson(request, MAX_BODY_BYTES));
      if (!parsed.success) throw new RouteError(400, "invalid-request");
      return parsed.data;
    };
    const log = (action: string, more: object = {}) => logger.info({ userId, space: id, action, ...more }, "space");
    if (id === undefined) {
      if (method === "GET") return send(response, 200, { spaces: await stored(spaces.list(userId)) });
      const { name } = await body(named);
      const made = randomUUID();
      if (!(await stored(spaces.create(made, name, person)))) throw new RouteError(409, "too-many-spaces");
      logger.info({ userId, space: made, action: "create" }, "space");
      return send(response, 201, { id: made, name, role: "owner" });
    }

    if (people && coded === undefined && method === "POST") {
      const { invite } = await body(joining);
      const role = await stored(spaces.join(id, hashInvite(invite), person));
      if (role === "invite-invalid") throw new RouteError(403, role);
      if (role === "space-full") throw new RouteError(409, role);
      log("join");
      options.onChange();
      return send(response, 200, { role });
    }
    const own = await stored(spaces.get(id, userId));
    // A person outside learns nothing about the space, not even that it is there.
    if (!own) throw new RouteError(404, "not-found");
    const needsOwner = () => {
      if (own.role !== "owner") throw new RouteError(403, "not-owner");
    };

    if (people && coded === undefined) {
      const list = await stored(spaces.people(id));
      return send(response, 200, { ...own, members: list.map((member) => ({ ...member, addedAt: member.addedAt.toISOString() })) });
    }
    if (coded !== undefined) {
      const memberId = decoded(coded);
      if (method === "POST") {
        needsOwner();
        const { role } = await body(ranking);
        if (memberId === userId) throw new RouteError(409, "owner-stays");
        if (role === "owner") {
          const result = await stored(spaces.transfer(id, userId, memberId));
          if (result !== "done") throw new RouteError(result === "not-found" ? 404 : 409, result);
        } else if (!(await stored(spaces.setRole(id, memberId, role)))) throw new RouteError(404, "not-found");
        log(`role-${role}`, { memberId });
      } else {
        if (memberId === userId && own.role === "owner") throw new RouteError(409, "owner-stays");
        if (memberId !== userId) needsOwner();
        if (!(await stored(spaces.leave(id, memberId)))) throw new RouteError(404, "not-found");
        log("remove", { memberId });
      }
      options.onChange();
      return send(response, 204);
    }
    if (boardId !== undefined) {
      const board = `board:${boardId}`;
      const ownsBoard = (await stored(members.role(board, userId))) === "owner";
      if (method === "POST") {
        // The owner of a board decides who opens it. They also need a part in the space that changes it.
        if (!ownsBoard) throw new RouteError(403, "not-owner");
        if (!canWrite(own.role)) throw new RouteError(403, "read-only");
        if (!(await stored(spaces.addBoard(id, board)))) throw new RouteError(409, "too-many-boards");
      } else {
        if (!ownsBoard) needsOwner();
        if (!(await stored(spaces.dropBoard(id, board)))) throw new RouteError(404, "not-found");
      }
      log(method === "POST" ? "add-board" : "drop-board", { board });
      options.onChange();
      return send(response, 204);
    }

    if (method === "GET") return send(response, 200, own);
    needsOwner();
    if (invites && method === "POST") {
      const { role } = await body(inviting);
      const code = newInviteCode();
      const expiresAt = new Date(Date.now() + INVITE_MS);
      if (!(await stored(spaces.invite(id, hashInvite(code), role, expiresAt)))) throw new RouteError(409, "too-many-invites");
      log("invite");
      return send(response, 201, { code, expiresAt: expiresAt.toISOString() });
    }
    if (invites) {
      await stored(spaces.cancelInvites(id));
    } else if (method === "POST") {
      await stored(spaces.rename(id, (await body(named)).name));
    } else {
      await stored(spaces.remove(id));
      log("delete");
      options.onChange();
    }
    send(response, 204);
  });
}

function decoded(userId: string): string {
  try {
    return decodeURIComponent(userId);
  } catch {
    // A broken escape names no account.
    throw new RouteError(404, "not-found");
  }
}
