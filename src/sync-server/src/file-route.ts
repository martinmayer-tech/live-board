import type { IncomingMessage, ServerResponse } from "node:http";
import { BOARD_ID, boardFileOf, openItems, readTitle } from "board-model";
import type * as Y from "yjs";
import { pathOf, RouteError, send } from "./http.ts";
import { servePerson, stored, type PersonRouteOptions } from "./person-route.ts";

const PATH = new RegExp(`^/api/v1/boards/(${BOARD_ID})/file$`);

export interface FileRouteOptions extends PersonRouteOptions {
  /** Reads a board as it is now, open or not. */
  view<T>(documentName: string, read: (doc: Y.Doc) => T): Promise<T>;
}

/** Gives the contents of a board to its members as a board file, for a backup (ADR-0152). Nobody gets what someone writes in private. Returns false for any other path. */
export async function handleFileRoute(request: IncomingMessage, response: ServerResponse, options: FileRouteOptions): Promise<boolean> {
  const match = PATH.exec(pathOf(request));
  if (!match) return false;
  const documentName = `board:${match[1]}`;
  return servePerson(request, response, options, ["GET"], async ({ person, members }) => {
    if ((await stored(members.role(documentName, person.userId))) === null) throw new RouteError(403, "not-a-member");
    send(response, 200, await stored(options.view(documentName, (doc) => ({ title: readTitle(doc), ...boardFileOf(openItems(doc)) }))));
  });
}
