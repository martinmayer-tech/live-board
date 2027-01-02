import type { IncomingMessage, ServerResponse } from "node:http";
import type { Logger } from "pino";
import { BOARD_ID } from "board-model";
import { z } from "zod";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable, type ConnectionUser, type TokenCheck } from "./auth.ts";
import { parse, tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import { hashPassword, isOpen, isPassword, linkCode, linkIdOf, signGuest, type BoardLink, type LinkStore } from "./links.ts";
import type { BoardRole } from "./membership.ts";

const PATH = new RegExp(`^/api/v1/(?:(guests)|boards/(${BOARD_ID})/(link|access))$`);
const DAY_MS = 86_400_000;
const MAX_LINK_DAYS = 365;

const password = z.string().min(4).max(128);
const linkRequest = z.object({ role: z.enum(["member", "commenter", "viewer"]), expiresInDays: z.number().int().min(1).max(MAX_LINK_DAYS).nullable(), password: password.nullable().optional() }).strict();
const guestRequest = z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{43}$/), name: z.string().max(256).default(""), password: z.string().max(128).optional() }).strict();

export interface LinkRouteOptions {
  /** Undefined with auth off, or with a store that predates links. */
  links: LinkStore | undefined;
  /** Signs the codes and the guest tokens. Undefined turns links off. */
  secret: string | undefined;
  /** Takes the token of a person or a guest. */
  checkVisitor: TokenCheck;
  /** The role of a person or a guest on a board now, or null. */
  roleOf(documentName: string, user: ConnectionUser): Promise<BoardRole | null>;
  allowedOrigins: ReadonlySet<string>;
  /** False for a person past their cap. */
  allowChange(userId: string): boolean;
  allowAccess(userId: string): boolean;
  /** False for a link past its cap of visits, or of passwords. */
  allowVisit(linkId: string): boolean;
  allowPassword(linkId: string): boolean;
  /** Runs after a link changed or closed, so its guests enter again. */
  onChange(documentName: string): void;
  logger: Logger;
}

const stored = <T>(work: Promise<T>): Promise<T> => work.catch(() => refuseCheck(new AuthUnavailable()));

/** Opens, changes, and closes the link of a board for its owner, and lets visitors in (ADR-0143). Returns false for any other path. */
export async function handleLinkRoute(request: IncomingMessage, response: ServerResponse, options: LinkRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const [, guests, boardId, kind] = match;
  const documentName = `board:${boardId}`;
  const { method = "" } = request;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    if (!(guests ? ["POST"] : kind === "access" ? ["GET"] : ["GET", "POST", "DELETE"]).includes(method)) throw new RouteError(405, "method-not-allowed");
    if (guests) {
      send(response, 201, await admit(await parse(request, guestRequest), options));
      return true;
    }
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const user = await options.checkVisitor(token).catch(refuseCheck);
    if (!(method === "GET" ? options.allowAccess(user.userId) : options.allowChange(user.userId))) throw tooManyRequests();
    const role = await stored(options.roleOf(documentName, user));
    if (role === null) throw new RouteError(403, "not-a-member");
    if (kind === "access") {
      send(response, 200, { role });
      return true;
    }
    if (role !== "owner") throw new RouteError(403, "not-owner");
    const { links, secret } = linksOn(options);
    const facts = (link: BoardLink | null) => ({
      link: link && isOpen(link) ? { code: linkCode(secret, link.id), role: link.role, hasPassword: link.password !== null, expiresAt: link.expiresAt?.toISOString() ?? null } : null,
    });
    if (method === "GET") {
      send(response, 200, facts(await stored(links.get(documentName))));
      return true;
    }
    if (method === "DELETE") {
      await stored(links.close(documentName));
      send(response, 204);
    } else {
      const wish = await parse(request, linkRequest);
      // A link past its end gets a new address, so an old message opens nothing again.
      const old = await stored(links.get(documentName));
      if (old && !isOpen(old)) await stored(links.close(documentName));
      const link = await stored(links.save(documentName, {
        role: wish.role,
        expiresAt: wish.expiresInDays === null ? null : new Date(Date.now() + wish.expiresInDays * DAY_MS),
        ...(wish.password === undefined ? {} : { password: wish.password === null ? null : await hashPassword(wish.password) }),
      }));
      send(response, 200, facts(link));
    }
    options.logger.info({ userId: user.userId, documentName, action: method === "DELETE" ? "close-link" : "save-link" }, "board link");
    options.onChange(documentName);
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      options.logger.error({ err }, "link route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}

function linksOn({ links, secret }: LinkRouteOptions): { links: LinkStore; secret: string } {
  if (!links || secret === undefined) throw new RouteError(503, "links-off");
  return { links, secret };
}

/** Checks the code and the password of a visitor, and gives them a token. */
async function admit(visit: z.infer<typeof guestRequest>, options: LinkRouteOptions): Promise<Record<string, unknown>> {
  const { links, secret } = linksOn(options);
  const id = linkIdOf(secret, visit.code);
  if (id === null) throw new RouteError(403, "link-closed");
  if (!options.allowVisit(id)) throw tooManyRequests();
  const link = await stored(links.byId(id));
  if (!link || !isOpen(link)) throw new RouteError(403, "link-closed");
  if (link.password !== null) {
    if (visit.password === undefined) throw new RouteError(403, "password-needed");
    if (!options.allowPassword(id)) throw tooManyRequests();
    if (!(await isPassword(visit.password, link.password))) throw new RouteError(403, "password-wrong");
  }
  const { token, user } = await signGuest(secret, link, visit.name);
  options.logger.info({ userId: user.userId, documentName: link.board }, "guest");
  return { token, board: link.board.replace(/^board:/, ""), role: link.role, userId: user.userId, name: user.name, expiresAt: new Date(user.expiresAt ?? 0).toISOString() };
}
