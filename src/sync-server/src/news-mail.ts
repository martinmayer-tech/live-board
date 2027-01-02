import { createTransport } from "nodemailer";
import type { Logger } from "pino";
import type { MailStore, Parcel } from "./mail-people.ts";
import type { MembershipStore } from "./membership.ts";
import { writeLetter, type Letter } from "./news-letter.ts";
import type { BoardSummary } from "./storage.ts";

export interface MailSettings {
  host: string;
  port: number;
  from: string;
  /** TLS from the first byte, as on port 465. */
  secure: boolean;
  /** Refuses a server that offers no STARTTLS. */
  startTls: boolean;
  user?: string;
  password?: string;
  /** The address of the page, and that of this server, both without a slash at the end. */
  pageUrl: string;
  ownUrl: string;
  /** How long news waits for its reader before a mail goes out. */
  waitMs: number;
}

export const STOP_PATH = "/api/v1/mail/stop";
const ROUND_MS = 60_000;
/** The rest after the mail server didn't answer. */
const REST_MS = 10 * 60_000;
const MAX_PER_ROUND = 200;

/** What became of a mail. With `later`, this address refused it for now. With `away`, no mail goes out at the moment. */
export type Sent = "sent" | "refused" | "later" | "away";
export type SendLetter = (address: string, letter: Letter, stopLink: string) => Promise<Sent>;

/** The steps in which a mail server judges one mail. A failure in any other step is one for everyone. */
const OWN_STEPS = ["RCPT TO", "DATA"];

/** Sorts a failed mail. */
export function failure(err: unknown): Sent {
  const { code, responseCode, command = "" } = (err ?? {}) as { code?: string; responseCode?: number; command?: string };
  // The library itself refuses an address that no server takes.
  if (code === "EENVELOPE" && command === "API") return "refused";
  if (!OWN_STEPS.includes(command) || typeof responseCode !== "number") return "away";
  return responseCode >= 500 ? "refused" : "later";
}

/** Sends mail through the SMTP server of the operator. */
export function createSender(settings: MailSettings, logger: Logger): SendLetter {
  const { host, port, secure, startTls, user, password, from } = settings;
  const transport = createTransport({
    host,
    port,
    secure,
    requireTLS: startTls && !secure,
    ignoreTLS: !startTls && !secure,
    ...(user ? { auth: { user, pass: password ?? "" } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    // A letter holds words that people wrote, so nothing in it may name a file or an address to load.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return async (address, letter, stopLink) => {
    try {
      await transport.sendMail({
        from: { name: "Live Board", address: from },
        to: { name: "", address },
        ...letter,
        headers: { "List-Unsubscribe": `<${stopLink}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click", "Auto-Submitted": "auto-generated" },
      });
      return "sent";
    } catch (err) {
      const result = failure(err);
      // The message of the error can hold the address.
      const { code, responseCode } = err as { code?: string; responseCode?: number };
      logger.warn({ code, responseCode, result }, "mail not sent");
      return result;
    }
  };
}

interface NewsMailOptions {
  settings: Pick<MailSettings, "pageUrl" | "ownUrl" | "waitMs">;
  mail: MailStore;
  members: MembershipStore;
  summaries: (names: readonly string[]) => Promise<Map<string, BoardSummary>>;
  send: SendLetter;
  logger: Logger;
}

export interface NewsMail {
  /** Sends each mail that is due. */
  round(now?: Date): Promise<void>;
  start(): void;
  stop(): Promise<void>;
}

/** Sends people the news that they didn't read on the page (ADR-0148). */
export function createNewsMail({ settings, mail, members, summaries, send, logger }: NewsMailOptions): NewsMail {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = Promise.resolve();
  let stopped = false;

  const carry = async (parcel: Parcel): Promise<Sent> => {
    const boards = [...new Set(parcel.notices.map(({ board }) => board))];
    // A person who left a board hears no more of it.
    const [roles, names] = [await members.rolesOf(parcel.userId, boards), await summaries(boards)];
    const news = parcel.notices.filter(({ board }) => roles.has(board)).map((notice) => ({ ...notice, title: names.get(notice.board)?.title ?? "" }));
    if (news.length === 0) return "sent";
    const stopLink = `${settings.ownUrl}${STOP_PATH}?code=${parcel.stopCode}`;
    return send(parcel.address, writeLetter(news, settings.pageUrl, stopLink), stopLink);
  };

  /** False when the mail server is away. */
  const round = async (now = new Date()): Promise<boolean> => {
    const later: string[] = [];
    for (let count = 0; count < MAX_PER_ROUND && !stopped; count++) {
      const parcel = await mail.claim(now, new Date(now.getTime() - settings.waitMs), later);
      if (!parcel) return true;
      const result = await carry(parcel).catch(async (err: unknown) => {
        await mail.release(parcel);
        throw err;
      });
      if (result === "later" || result === "away") await mail.release(parcel);
      if (result === "away") return false;
      if (result === "later") later.push(parcel.userId);
    }
    return true;
  };

  const next = (wait: number) => {
    if (stopped) return;
    timer = setTimeout(() => {
      running = round().then(
        (up) => next(up ? ROUND_MS : REST_MS),
        (err: unknown) => {
          logger.error({ reason: err instanceof Error ? err.message : "unknown" }, "news not mailed");
          next(ROUND_MS);
        },
      );
    }, Math.min(wait, Math.max(1000, settings.waitMs)));
    timer.unref();
  };

  return {
    async round(now) {
      await round(now);
    },
    start: () => next(ROUND_MS),
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
