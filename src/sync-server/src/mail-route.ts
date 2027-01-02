import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { AuthUnavailable } from "./auth.ts";
import { pathOf, readJson, refuseCheck, RouteError, send, sendError } from "./http.ts";
import { MAIL_CHOICES, type MailStore } from "./mail-people.ts";
import { STOP_PATH } from "./news-mail.ts";
import { servePerson, stored, type PersonRouteOptions } from "./person-route.ts";

const PATH = "/api/v1/mail";
const CODE = /^[A-Za-z0-9_-]{43}$/;
const MAX_BODY_BYTES = 1024;
const choosing = z.object({ choice: z.enum(MAIL_CHOICES) }).strict();

export interface MailRouteOptions extends PersonRouteOptions {
  /** Undefined when the server sends no mail. */
  mail: MailStore | undefined;
}

function sendPage(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  });
  response.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Live Board mail</title></head><body style="max-width:32rem;margin:4rem auto;padding:0 1rem;font:18px/1.5 sans-serif"><h1>Live Board mail</h1>${body}</body></html>`);
}

/** The page behind the stop link of a mail. A mail program may open each link, so only the button stops the mails. */
async function serveStop(request: IncomingMessage, response: ServerResponse, mail: MailStore): Promise<void> {
  const code = new URL(request.url ?? "/", "http://local").searchParams.get("code") ?? "";
  if (!CODE.test(code)) return sendPage(response, 404, "<p>This link isn't complete. Copy the whole link from the mail.</p>");
  if (request.method === "GET") return sendPage(response, 200, '<form method="post"><p>You get a mail when people name you or answer you on a board.</p><button style="font:inherit;padding:.5rem 1rem">Stop these mails</button></form>');
  if (request.method !== "POST") throw new RouteError(405, "method-not-allowed");
  // The body of a press says nothing that the link doesn't.
  request.resume();
  const found = await mail.stop(code).catch(() => refuseCheck(new AuthUnavailable()));
  sendPage(response, found ? 200 : 404, found ? "<p>You get no more of these mails. You can switch them on again on your home page.</p>" : "<p>This link no longer works.</p>");
}

/** Serves the choice of mails, and the link that stops them (ADR-0148). Returns false for any other path. */
export async function handleMailRoute(request: IncomingMessage, response: ServerResponse, options: MailRouteOptions): Promise<boolean> {
  const path = pathOf(request);
  const { mail } = options;
  if (path === STOP_PATH && mail) {
    try {
      await serveStop(request, response, mail);
    } catch (err) {
      if (!(err instanceof RouteError)) throw err;
      sendError(response, err);
    }
    return true;
  }
  if (path !== PATH) return false;
  return servePerson(request, response, options, ["GET", "POST"], async ({ person: { userId, email }, method }) => {
    if (!mail) return send(response, 200, { on: false });
    if (method === "POST") {
      const parsed = choosing.safeParse(await readJson(request, MAX_BODY_BYTES));
      if (!parsed.success) throw new RouteError(400, "invalid-request");
      await stored(mail.choose(userId, parsed.data.choice));
      return send(response, 204);
    }
    const { choice } = await stored(mail.read(userId));
    send(response, 200, { on: true, choice, address: email ?? null });
  });
}
