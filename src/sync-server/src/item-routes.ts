import type { IncomingMessage, ServerResponse } from "node:http";
import {
  MAX_COMMENT_LENGTH, addFacts, changeFacts, deleteItems, listFacts, listItems, listThreads, readTitle, reply, resolveThread, startThread,
  type Author, type ItemFacts, type ItemPatch, type Thread,
} from "board-model";
import type * as Y from "yjs";
import { z } from "zod";
import { authoriseAgent, needsWrite, parse, recheckAgent, refuseRoute, type AgentIdentity, type BoardRouteOptions } from "./board-routes.ts";
import { pathOf, refuseCheck, RouteError, send } from "./http.ts";

const ITEM_ROUTE = /^\/api\/v1\/boards\/([a-z0-9-]{1,64})\/(items|comments)(?:\/([A-Za-z0-9_-]{1,64}))?$/;
/** Room for a large diagram in one call (ADR-0122). */
export const MAX_ITEMS_PER_CALL = 1000;
export const MAX_ITEMS_BODY_BYTES = 512 * 1024;
/** The ids travel in the address, which Node caps at 16 KiB with the headers. */
export const MAX_DELETES_PER_CALL = 200;

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const fields = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));
const newItems = z.object({ items: z.array(fields).min(1).max(MAX_ITEMS_PER_CALL) }).strict();
const itemChanges = z.object({ changes: z.array(z.looseObject({ id }).and(fields)).min(1).max(MAX_ITEMS_PER_CALL) }).strict();
const text = z.string().max(MAX_COMMENT_LENGTH).refine((value) => value.trim() !== "", "a comment needs words");
const place = z.number().min(-1e9).max(1e9);
const newComment = z.union([
  z.object({ thread: id, text }).strict(),
  z.object({ on: id, text }).strict(),
  z.object({ x: place, y: place, text }).strict(),
]);
const commentChange = z.object({ resolved: z.boolean() }).strict();
type NewComment = z.infer<typeof newComment>;

const weigh = (value: unknown): number => JSON.stringify(value).length;

/** A thread as an agent sees it. It names each writer, and leaves out their account. */
function threadFacts({ id: threadId, x, y, on, resolved, messages }: Thread) {
  return { id: threadId, x, y, ...(on ? { on } : {}), resolved, messages: messages.map(({ author, text: said, at }) => ({ author: author.name, text: said, at: new Date(at).toISOString() })) };
}

/** The objects with these ids, in the order of the ids. It finds nothing that someone writes in private. */
function itemsIn(doc: Y.Doc, ids: readonly string[]): ItemFacts[] {
  const items = new Map(listFacts(doc).map((item) => [item.id, item]));
  return ids.map((wanted) => {
    const item = items.get(wanted);
    if (!item) throw new RouteError(404, "not-found", `no item ${wanted}`);
    return item;
  });
}

function addComment(doc: Y.Doc, input: NewComment, author: Author, now: number): string {
  if ("thread" in input) {
    if (!listThreads(doc).some((thread) => thread.id === input.thread) || !reply(doc, input.thread, author, input.text, now)) throw new RouteError(404, "not-found");
    return input.thread;
  }
  if ("x" in input) return startThread(doc, { x: input.x, y: input.y, on: "" }, author, input.text, now);
  const item = listItems(doc).find((other) => other.id === input.on);
  if (!item) throw new RouteError(404, "not-found", `no item ${input.on}`);
  // A connector has no corner of its own to hold a pin, so the thread rests at its middle.
  const pin = item.kind === "connector" ? { x: item.x + item.w / 2, y: item.y + item.h / 2, on: "" } : { x: item.w, y: 0, on: item.id };
  return startThread(doc, pin, author, input.text, now);
}

/** Serves every object of a board, and its comments, to agents (ADR-0122). Returns false for any other path. */
export async function handleItemRoute(request: IncomingMessage, response: ServerResponse, options: BoardRouteOptions): Promise<boolean> {
  const match = ITEM_ROUTE.exec(pathOf(request));
  const [, boardId = "", kind, threadId] = match ?? [];
  if (!match || (kind === "items" && threadId !== undefined)) return false;
  const documentName = `board:${boardId}`;
  const call = threadId === undefined ? `${request.method} ${kind}` : `${request.method} thread`;
  const { boards } = options;
  try {
    const agent = await authoriseAgent(request, boardId, options);
    /** Checks the token again after the body, then edits the board and logs it. */
    const edit = async <T>(action: string, count: number, change: (doc: Y.Doc) => T): Promise<T> => {
      needsWrite(await recheckAgent(request, documentName, options).catch(refuseCheck));
      const result = await boards.edit(documentName, agent, change);
      options.logger.info({ tokenId: agent.record.id, documentName, action, count }, "agent edit");
      return result;
    };
    if (call === "GET items") {
      return done(response, 200, await boards.read(documentName, agent, (doc) => ({ title: readTitle(doc), items: listFacts(doc) }), weigh));
    }
    if (call === "GET comments") {
      return done(response, 200, { threads: await boards.read(documentName, agent, (doc) => listThreads(doc).map(threadFacts), weigh) });
    }
    if (!["POST items", "PATCH items", "DELETE items", "POST comments", "PATCH thread"].includes(call)) throw new RouteError(405, "method-not-allowed");
    needsWrite(agent);
    if (call === "POST items") {
      const { items } = await parse(request, newItems, MAX_ITEMS_BODY_BYTES);
      return done(response, 201, { items: await edit("add-items", items.length, (doc) => itemsIn(doc, addFacts(doc, items as ItemPatch[]))) });
    }
    if (call === "PATCH items") {
      const { changes } = await parse(request, itemChanges, MAX_ITEMS_BODY_BYTES);
      const changed = await edit("change-items", changes.length, (doc) => {
        changeFacts(doc, changes);
        return itemsIn(doc, changes.map((change) => change.id));
      });
      return done(response, 200, { items: changed });
    }
    if (call === "DELETE items") {
      const ids = deletedIds(request);
      await edit("delete-items", ids.length, (doc) => {
        if (itemsIn(doc, ids).some((item) => item.locked)) throw new RouteError(400, "invalid-request", "an item is locked");
        deleteItems(doc, ids);
      });
      return done(response, 204);
    }
    if (call === "POST comments") {
      const input = await parse(request, newComment);
      const thread = await edit("comment", 1, (doc) => {
        const added = addComment(doc, input, authorOf(agent), Date.now());
        return threadFacts(listThreads(doc).find((one) => one.id === added) as Thread);
      });
      return done(response, 201, { thread });
    }
    const { resolved } = await parse(request, commentChange);
    await edit("resolve-comment", 1, (doc) => {
      if (!listThreads(doc).some((thread) => thread.id === threadId)) throw new RouteError(404, "not-found");
      resolveThread(doc, threadId as string, resolved);
    });
    return done(response, 204);
  } catch (err) {
    refuseRoute(response, err, options.logger);
    return true;
  }
}

/** People see the name of the token beside what it says. */
const authorOf = (agent: AgentIdentity): Author => ({ id: `agent:${agent.record.id}`, name: agent.record.name });

function deletedIds(request: IncomingMessage): string[] {
  const ids = new URL(request.url ?? "/", "http://board").searchParams.get("ids")?.split(",") ?? [];
  if (!z.array(id).min(1).max(MAX_DELETES_PER_CALL).safeParse(ids).success) throw new RouteError(400, "invalid-request");
  return ids;
}

function done(response: ServerResponse, status: number, body?: unknown): true {
  send(response, status, body);
  return true;
}
