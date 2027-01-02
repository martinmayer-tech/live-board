import type { IncomingMessage, ServerResponse } from "node:http";
import { BOARD_ID, deleteMessage, ITEM_ID, listThreads, MAX_COMMENT_LENGTH, MAX_ID_LENGTH, MAX_MENTIONS, MAX_NAME_LENGTH, POSITION_LIMIT, reply, resolveThread, startThread, type Thread } from "board-model";
import type { Logger } from "pino";
import type * as Y from "yjs";
import { z } from "zod";
import { isAgentToken } from "./agent-tokens.ts";
import { AuthUnavailable, type ConnectionUser, type TokenCheck } from "./auth.ts";
import { parse, tooManyRequests } from "./board-routes.ts";
import { allowPage, bearer, pathOf, refuseCheck, RouteError, send, sendError, sendPreflight } from "./http.ts";
import type { BoardRole } from "./membership.ts";

const PATH = new RegExp(`^/api/v1/boards/(${BOARD_ID})/threads(?:/(${ITEM_ID})(?:/(messages)(?:/(${ITEM_ID}))?)?)?$`);

const words = { text: z.string().max(MAX_COMMENT_LENGTH).refine((text) => text.trim() !== ""), to: z.array(z.object({ id: z.string().max(MAX_ID_LENGTH), name: z.string().max(MAX_NAME_LENGTH) }).strict()).max(MAX_MENTIONS).default([]) };
const place = z.number().min(-POSITION_LIMIT).max(POSITION_LIMIT);
const newThread = z.object({ x: place, y: place, on: z.union([z.literal(""), z.string().regex(new RegExp(`^${ITEM_ID}$`))]), ...words }).strict();
const newMessage = z.object(words).strict();
const change = z.object({ resolved: z.boolean() }).strict();

export interface ThreadRouteOptions {
  checkVisitor: TokenCheck;
  roleOf(documentName: string, user: ConnectionUser): Promise<BoardRole | null>;
  allowedOrigins: ReadonlySet<string>;
  allowRequest(userId: string): boolean;
  /** Changes the board in the name of a person. */
  edit<T>(documentName: string, user: ConnectionUser, change: (doc: Y.Doc) => T): Promise<T>;
  logger: Logger;
}

/** Writes the comments of people whose page can't change the board (ADR-0143). Returns false for any other path. */
export async function handleThreadRoute(request: IncomingMessage, response: ServerResponse, options: ThreadRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const [, boardId, threadId = "", messages, messageId] = match;
  const documentName = `board:${boardId}`;
  const { method = "" } = request;
  try {
    allowPage(request, response, options.allowedOrigins);
    if (method === "OPTIONS") {
      sendPreflight(response);
      return true;
    }
    if (method !== (messageId === undefined ? "POST" : "DELETE")) throw new RouteError(405, "method-not-allowed");
    const token = bearer(request);
    if (isAgentToken(token)) throw new RouteError(401, "unauthorised");
    const user = await options.checkVisitor(token).catch(refuseCheck);
    if (!options.allowRequest(user.userId)) throw tooManyRequests();
    const edit = async <T>(run: (doc: Y.Doc) => T): Promise<T> => {
      // After the body, so a role that changed during a slow upload counts.
      const role = await options.roleOf(documentName, user).catch(() => refuseCheck(new AuthUnavailable()));
      if (role === null) throw new RouteError(403, "not-a-member");
      if (role === "viewer") throw new RouteError(403, "read-only");
      return options.edit(documentName, user, run);
    };
    const author = { id: user.userId, name: user.name };
    if (messageId !== undefined) {
      await edit((doc) => {
        const message = find(doc, threadId).messages.find(({ id }) => id === messageId);
        if (!message) throw new RouteError(404, "not-found");
        if (message.author.id !== user.userId) throw new RouteError(403, "not-yours");
        deleteMessage(doc, threadId, messageId);
      });
      send(response, 204);
    } else if (messages) {
      const { text, to } = await parse(request, newMessage);
      await edit((doc) => reply(doc, find(doc, threadId).id, author, text, Date.now(), to));
      send(response, 204);
    } else if (threadId) {
      const { resolved } = await parse(request, change);
      await edit((doc) => resolveThread(doc, find(doc, threadId).id, resolved));
      send(response, 204);
    } else {
      const { text, to, ...pin } = await parse(request, newThread);
      send(response, 201, { id: await edit((doc) => startThread(doc, pin, author, text, Date.now(), to)) });
    }
  } catch (err) {
    if (err instanceof RouteError) {
      sendError(response, err);
    } else {
      options.logger.error({ err }, "thread route failed");
      send(response, 500, { error: "internal" });
    }
  }
  return true;
}

function find(doc: Y.Doc, id: string): Thread {
  const thread = listThreads(doc).find((one) => one.id === id);
  if (!thread) throw new RouteError(404, "not-found");
  return thread;
}
