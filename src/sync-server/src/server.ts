import { setTimeout as delay } from "node:timers/promises";
import { Database } from "@hocuspocus/extension-database";
import { Server, type Connection } from "@hocuspocus/server";
import type { Duplex } from "node:stream";
import type { Logger } from "pino";
import pino from "pino";
import { BOARD_ID, digestOf, holdsRetired, readTitle, type Digest } from "board-model";
import * as Y from "yjs";
import { allowsBoard, isAgentToken, isGuestToken, verifyAgentToken } from "./agent-tokens.ts";
import { createKeyRateCap } from "./board-api.ts";
import { createEventStreams, followUnlessResetting } from "./board-events.ts";
import { createHistoryReset, DEFAULT_HISTORY, type HistorySettings } from "./history.ts";
import { handleFileRoute } from "./file-route.ts";
import { handleItemRoute } from "./item-routes.ts";
import { handleBoardRoute, tooManyRequests, type AgentIdentity, type BoardAccess, type BoardRouteOptions } from "./board-routes.ts";
import { pathOf, refuseUpgrade, RouteError, sendError } from "./http.ts";
import { applyAgentEdit, createBoardCopies } from "./agent-edit.ts";
import { ANONYMOUS, AuthUnavailable, createTokenCheck, Unauthorised, type AuthSettings, type ConnectionUser } from "./auth.ts";
import { createByteBudget, createConnectionCount, createSizeCap, createSyncRequestCheck, createWarnOnce, MAX_BOARD_BYTES } from "./limits.ts";
import { handleLinkRoute } from "./link-routes.ts";
import { createMemoryLinks, isOpen, verifyGuest, type BoardLink } from "./links.ts";
import { BoardRefused, canWrite, createMemoryMembership, type BoardRole, type MembershipStore } from "./membership.ts";
import { handleBoardListRoute } from "./board-list-route.ts";
import { handleMemberRoute } from "./member-routes.ts";
import { handleSpaceTemplateRoute, handleTemplateRoute } from "./template-routes.ts";
import { createMemoryTemplates } from "./templates.ts";
import { handleNoticeRoute } from "./notice-routes.ts";
import { ACTIVITY_MS, createActivityWatch, createMemoryActivity } from "./activity.ts";
import { handleActivityRoute } from "./activity-route.ts";
import { ADDRESS_MS, createMemoryMail } from "./mail-people.ts";
import { handleMailRoute } from "./mail-route.ts";
import { createNewsMail, createSender, type MailSettings } from "./news-mail.ts";
import { createMemoryFollowers, createMemoryNotices, createNoticeWatch, NOTICE_MS } from "./notices.ts";
import { handlePictureRoute } from "./picture-routes.ts";
import { createMemoryPictures } from "./pictures.ts";
import { handleWalkRoute } from "./walk-routes.ts";
import { createMemoryWalks } from "./walks.ts";
import { createLinkPreviews, type LinkPreviews } from "./link-preview.ts";
import { MEDIA_WAIT_MS, createMemoryMedia } from "./media.ts";
import { handleMediaRoute } from "./media-routes.ts";
import { handleShelfRoute } from "./shelf-routes.ts";
import { handleSpaceRoute } from "./space-routes.ts";
import { createMemorySpaces, createMemoryStars } from "./spaces.ts";
import { createPresenceStamp } from "./presence.ts";
import type { ProximityClient } from "./proximity.ts";
import { handleVersionRoute } from "./version-routes.ts";
import { createMemoryVersions, type MemoryVersions } from "./versions.ts";
import { handleSpaceTicketRoute } from "./space-ticket-route.ts";
import type { BoardStore, BoardSummary, BoardWords } from "./storage.ts";
import { handleThreadRoute } from "./thread-routes.ts";
import { handleTokenRoute } from "./token-routes.ts";
import { createTokenSession, type TokenSession } from "./token-session.ts";
import { createMemoryTokenStore, KEPT_TOKEN_MS } from "./token-store.ts";

const BOARD_NAME_PATTERN = new RegExp(`^board:${BOARD_ID}$`);
const LOG_NAME_LIMIT = 70;
const HEALTH_PATH = "/healthz";
const API_PREFIX = "/api/";

export interface SyncServerOptions {
  port: number;
  /** Interface to listen on. Defaults to 127.0.0.1, so a host run stays local. */
  host?: string;
  /** Browser origins that may connect. A client with no Origin header, such as a server tool, may connect. */
  allowedOrigins?: readonly string[];
  logger?: Logger;
  /** Token checks, or `{ disabled: true }`. Required, so no caller opens boards by accident. */
  auth: AuthSettings;
  /** PostgreSQL board store. Without one, boards live only in memory. */
  store?: BoardStore;
  /** Who may open each board (ADR-0093). Defaults to the store's records, or to memory. */
  members?: MembershipStore;
  /** Largest encoded board state in bytes. Defaults to MAX_BOARD_BYTES. Tests set a small cap. */
  maxBoardBytes?: number;
  /** Sync requests per socket in each 10-second window. Defaults to 10. A test raises it to reach the slow-reader check. */
  syncRequestsPerSocket?: number;
  /** Signs and checks agent tokens (ADR-0022). Without it, agent tokens are off. */
  agentTokenSecret?: string | undefined;
  /** Gets tickets for the space of a board, and ends the voice of a removed person (ADR-0103). Unset turns both off. */
  proximity?: ProximityClient | undefined;
  /** The mail server for news. Undefined sends none (ADR-0148). */
  mail?: MailSettings;
  /** Reads what is behind web links. True reads the public internet, and unset reads nothing (ADR-0153). */
  linkPreviews?: boolean | LinkPreviews;
  /** Gap between retries of failed board stores. Defaults to STORE_RETRY_MS. Tests set a short gap. */
  storeRetryMs?: number;
  /** How long a board rests before a store. Defaults to DEBOUNCE_MS. Tests set a short wait. */
  storeDebounceMs?: number;
  /** Update bytes per person in each window. Defaults to SYNC_BYTES_PER_PERSON. Tests set a small number. */
  syncBytes?: number;
  /** When a board history is rebuilt (ADR-0078). Unset fields take the defaults. */
  history?: Partial<HistorySettings>;
}

/** The waits before a membership check that can't run tries again. */
const RECHECK_RETRY_MS: readonly number[] = [200, 600];
// A board whose store failed retries this often until a store works (ADR-0038).
const STORE_RETRY_MS = 5000;
const DEFAULT_ALLOWED_ORIGINS = ["http://127.0.0.1:5173", "http://localhost:5173"];
// One message may carry a board at its cap, plus room for the sync framing (ADR-0030).
const PAYLOAD_MARGIN_BYTES = 64 * 1024;
// A crash loses at most MAX_DEBOUNCE_MS of edits (ADR-0005).
const DEBOUNCE_MS = 2000;
const MAX_DEBOUNCE_MS = 10_000;
// Yjs sync message types. Step 1 asks for the board, and step 2 and update carry one.
const SYNC_STEP_1 = 0;
const SYNC_STEP_2 = 1;
const SYNC_UPDATE = 2;
/** Sync requests per socket, and per person across sockets, in each 10-second window (ADR-0090). */
const SYNC_REQUESTS_PER_SOCKET = 10;
const SYNC_REQUESTS_PER_PERSON = 30;
/** Update bytes per person in the same window. Eight boards at the size cap fit (ADR-0130). */
const SYNC_BYTES_PER_PERSON = 32 * 1024 * 1024;
const SYNC_REQUEST_WINDOW_MS = 10_000;
/** Board connections per socket and per person (ADR-0090). */
const MAX_CONNECTIONS_PER_SOCKET = 8;
const MAX_CONNECTIONS_PER_PERSON = 32;
/** Close code for a client over a sync or connection cap, after HTTP 429 (ADR-0090). */
const RATE_LIMITED_CODE = 4429;
/** Close code for a refused update, after HTTP 413 (ADR-0016). */
const BOARD_TOO_LARGE = { code: 4413, reason: "board-too-large" };
/** Close code for a board whose history was rebuilt, so the client must reload it (ADR-0078). */
const BOARD_RESET = { code: 4409, reason: "board-reset" };

/** A refused connection. Hocuspocus reads the own code and reason fields to close it. */
class Refusal extends Error {
  readonly code?: number;
  readonly reason: string;
  constructor(close: { code?: number; reason: string }) {
    super(close.reason);
    this.name = "Refusal";
    if (close.code !== undefined) this.code = close.code;
    this.reason = close.reason;
  }
}

/** Hocuspocus treats a falsy rejection as "response sent", so this rejects with undefined. */
function responseSent(): Promise<never> {
  // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- Hocuspocus needs a falsy rejection
  return Promise.reject(undefined);
}
/** Close code for a revoked agent token, after HTTP 401 (ADR-0022). */
const TOKEN_REVOKED = { code: 4401, reason: "token-revoked" };
/** Close code for a token past its expiry (ADR-0083). */
const TOKEN_EXPIRED = { code: 4401, reason: "token-expired" };
/** Close code for a renewed token that fails its check (ADR-0092). */
const UNAUTHORISED = { code: 4401, reason: "unauthorised" };
/** Close code for a token check that can't run, after HTTP 503 (ADR-0092). */
const AUTH_UNAVAILABLE = { code: 4503, reason: "auth-unavailable" };
/** The token is good, but the person got another role since they joined. */
class RoleChanged extends Unauthorised {}

/** The page joins again at once, with its new role (ADR-0121). */
const ROLE_CHANGED = { code: 4410, reason: "role-changed" };
/** Close code for a person who is not a member of the board, or no longer one, after HTTP 403 (ADR-0093). */
const NOT_A_MEMBER = { code: 4403, reason: "not-a-member" };
/** An operator can bring a deleted board back within this time (ADR-0125). */
export const DELETED_BOARD_MS = 30 * 86_400_000;
const PURGE_EVERY_MS = 86_400_000;
const NO_DIGEST: Digest = { sketch: { w: 0, h: 0, marks: [] }, words: "", items: "" };
/** The rest between two old boards that get a digest at the start. */
const DIGEST_REST_MS = 20;
/** Requests per second per agent token on the board routes (ADR-0023). */
const AGENT_REQUESTS_PER_SECOND = 20;
/** Requests and handled board bytes per second for all agent tokens of one person (ADR-0096). */
const OWNER_REQUESTS_PER_SECOND = 60;
const OWNER_BYTES_PER_SECOND = 8 * 1024 * 1024;
/** Tickets for the voice space per person in each minute (ADR-0103). */
const SPACE_TICKETS_PER_MINUTE = 10;
/** Invites, joins, and removals per person in each minute (ADR-0103). */
const MEMBER_CHANGES_PER_MINUTE = 30;
const BOARD_LISTS_PER_MINUTE = 120;
/** A backup reads one board after the other. */
const FILE_READS_PER_MINUTE = 60;
/** Changes of spaces and stars, and searches, per person in each minute (ADR-0147). */
const SPACE_CHANGES_PER_MINUTE = 60;
/** The wait before another try, after the check of a space change failed. */
const SPACE_RETRY_MS = 5000;
/** The requests for the templates of one person. A gallery reads each file for its picture (ADR-0139). */
const TEMPLATE_REQUESTS_PER_MINUTE = 120;
/** A page asks when it shows again, and clears a thread that the person reads (ADR-0137). */
const NOTICE_REQUESTS_PER_MINUTE = 120;
/** The requests for pictures of one person. A page that opens a board asks for all of its pictures at once (ADR-0120). */
const PICTURE_ADDS_PER_MINUTE = 60;
const PICTURE_READS_PER_MINUTE = 1200;
/** The sound of one walk can weigh 8 MB (ADR-0146). */
const WALK_CHANGES_PER_MINUTE = 20;
const WALK_READS_PER_MINUTE = 120;
/** The parts of media files, of 2 MiB each, and the links that the server reads (ADR-0153). */
const MEDIA_CHANGES_PER_MINUTE = 120;
const MEDIA_READS_PER_MINUTE = 600;
const PREVIEWS_PER_MINUTE = 30;
/** Visits through one link, and passwords tried on it, in each minute (ADR-0143). */
const VISITS_PER_MINUTE = 300;
const PASSWORDS_PER_MINUTE = 60;
/** The board connections of all guests of one link. */
const MAX_GUEST_CONNECTIONS = 200;
/** A page asks for its role each time it joins. */
const ACCESS_CHECKS_PER_MINUTE = 120;
const COMMENTS_PER_MINUTE = 60;
/** Each read of a version can carry a board at its cap (ADR-0133). */
const VERSION_REQUESTS_PER_MINUTE = 60;

/** Where board states rest between loads: PostgreSQL, or a map in this process. */
type BoardStates = Pick<BoardStore, "fetch" | "store" | "reset" | "summaries" | "search">;

function createMemoryBoardStates(versions: MemoryVersions): BoardStates {
  const states = new Map<string, Uint8Array>();
  const summaries = new Map<string, BoardSummary>();
  const digests = new Map<string, Digest>();
  return {
    fetch(name) {
      return Promise.resolve(states.get(name) ?? null);
    },
    store(name, state, title = "", digest?: Digest) {
      const [before, at] = [states.get(name), summaries.get(name)?.updatedAt];
      if (before && at) versions.keep(name, before, at);
      states.set(name, state);
      summaries.set(name, { title, updatedAt: new Date(), ...(digest && { sketch: digest.sketch }) });
      digests.set(name, digest ?? NO_DIGEST);
      return Promise.resolve();
    },
    search(names, wanted, limit) {
      const holds = ({ title, words: text }: BoardWords) => wanted.every((word) => `${title} ${text}`.toLowerCase().includes(word));
      const all = names.flatMap((name) => {
        const digest = digests.get(name);
        return digest ? [{ name, title: summaries.get(name)?.title ?? "", words: digest.words, items: digest.items }] : [];
      });
      return Promise.resolve(all.filter(holds).slice(0, limit));
    },
    summaries: () => Promise.resolve(new Map(summaries)),
    // Memory mode keeps no archive, so old states don't pile up until restart (ADR-0083).
    reset(name, _oldState, newState) {
      states.set(name, newState);
      return Promise.resolve();
    },
  };
}

export interface SyncServer {
  readonly port: number;
  listen(): Promise<void>;
  /** Stores and closes every board. Returns the boards it could not store (ADR-0038). */
  destroy(): Promise<string[]>;
  /** Board history resets run since start (ADR-0078). */
  historyResets(): number;
  /** Boards in memory now. A board leaves once nobody uses it and its last store succeeded (ADR-0098). */
  openBoards(): number;
}

export function createSyncServer(options: SyncServerOptions): SyncServer {
  const logger = options.logger ?? pino();
  const store = options.store;
  const checkToken = createTokenCheck(options.auth);
  const allowedOrigins = new Set(options.allowedOrigins ?? DEFAULT_ALLOWED_ORIGINS);
  const warnOnce = createWarnOnce(logger);
  const stampPresence = createPresenceStamp(warnOnce);
  const maxBoardBytes = options.maxBoardBytes ?? MAX_BOARD_BYTES;
  const allowsSize = createSizeCap(maxBoardBytes);
  const checkSyncRequest = createSyncRequestCheck({
    maxBufferedBytes: maxBoardBytes,
    perSocket: options.syncRequestsPerSocket ?? SYNC_REQUESTS_PER_SOCKET,
    perPerson: SYNC_REQUESTS_PER_PERSON,
    windowMs: SYNC_REQUEST_WINDOW_MS,
  });
  const socketConnections = createConnectionCount(MAX_CONNECTIONS_PER_SOCKET);
  const personConnections = createConnectionCount(MAX_CONNECTIONS_PER_PERSON);
  const guestConnections = createConnectionCount(MAX_GUEST_CONNECTIONS);
  // Without PostgreSQL, token records live in memory, so a restart voids every agent token.
  const agentTokens = store?.agentTokens ?? createMemoryTokenStore();
  const memorySpaces = createMemorySpaces();
  const spaces = store ? store.spaces : memorySpaces;
  const stars = store ? store.stars : createMemoryStars();
  // With auth off, every client is one anonymous user, so nobody owns a board (ADR-0093).
  const members = "disabled" in options.auth ? undefined : (options.members ?? store?.members ?? createMemoryMembership(memorySpaces.access));
  // Without PostgreSQL, board states live in a map until the process ends (ADR-0027).
  const memoryVersions = createMemoryVersions();
  const boards: BoardStates = store ?? createMemoryBoardStates(memoryVersions);
  const templates = store ? store.templates : createMemoryTemplates();
  const notices = store ? store.notices : createMemoryNotices();
  const followers = store ? store.followers : createMemoryFollowers();
  const watch = members && notices && followers && createNoticeWatch({ store: notices, members, followers, logger });
  const mail = options.mail && notices && (store ? store.mail : createMemoryMail(notices));
  // With auth off, every client is the same anonymous user, so a list of who did what says nothing.
  const activity = members && (store ? store.activity : createMemoryActivity());
  const deeds = activity && createActivityWatch();
  /** Writes the work on a board that the list doesn't hold yet. */
  const keepActivity = async (documentName: string, document: Y.Doc | undefined): Promise<void> => {
    if (document && deeds) await activity.keep(deeds.take(documentName, document));
  };
  const versions = store ? store.versions : memoryVersions;
  const links = members && (store ? store.links : createMemoryLinks());
  // Boards whose last store failed. They stay loaded until a store works (ADR-0038).
  const unstored = new Set<string>();
  let stopping = false;
  /** The digest of a board. A board that breaks it still gets its store. */
  const digestIn = (document: Y.Doc, documentName: string): Digest | undefined => {
    try {
      return digestOf(document);
    } catch (err) {
      logger.error({ err, documentName }, "no digest");
      return undefined;
    }
  };
  const storeBoard = async (documentName: string, state: Uint8Array): Promise<void> => {
    try {
      const document = hocuspocus.hocuspocus.documents.get(documentName);
      await boards.store(documentName, state, document && readTitle(document), document && digestIn(document, documentName));
      unstored.delete(documentName);
      // The board counts more than the list, so a failure here leaves the store as it is.
      await keepActivity(documentName, document).catch(() => logger.warn({ documentName }, "activity not stored"));
    } catch (err) {
      unstored.add(documentName);
      logger.error({ documentName, reason: err instanceof Error ? err.message : "unknown" }, "store failed");
      throw err;
    }
  };

  const allowAgentRequest = createKeyRateCap(AGENT_REQUESTS_PER_SECOND);
  const allowOwnerRequest = createKeyRateCap(OWNER_REQUESTS_PER_SECOND);
  const allowSpaceTicket = createKeyRateCap(SPACE_TICKETS_PER_MINUTE, 60_000);
  const pictures = store?.pictures ?? createMemoryPictures();
  const walks = store ? store.walks : createMemoryWalks();
  const media = store ? store.media : createMemoryMedia();
  const previews = options.linkPreviews === true ? createLinkPreviews(pictures) : options.linkPreviews || undefined;
  const allowMedia = { change: createKeyRateCap(MEDIA_CHANGES_PER_MINUTE, 60_000), read: createKeyRateCap(MEDIA_READS_PER_MINUTE, 60_000), preview: createKeyRateCap(PREVIEWS_PER_MINUTE, 60_000) };
  const allowWalkChange = createKeyRateCap(WALK_CHANGES_PER_MINUTE, 60_000);
  const allowWalkRead = createKeyRateCap(WALK_READS_PER_MINUTE, 60_000);
  const allowPictureAdd = createKeyRateCap(PICTURE_ADDS_PER_MINUTE, 60_000);
  const allowPictureRead = createKeyRateCap(PICTURE_READS_PER_MINUTE, 60_000);
  const allowVersionRequest = createKeyRateCap(VERSION_REQUESTS_PER_MINUTE, 60_000);
  const allowSpaceChange = createKeyRateCap(SPACE_CHANGES_PER_MINUTE, 60_000);
  const allowBoardList = createKeyRateCap(BOARD_LISTS_PER_MINUTE, 60_000);
  const allowFileRead = createKeyRateCap(FILE_READS_PER_MINUTE, 60_000);
  const allowNoticeRequest = createKeyRateCap(NOTICE_REQUESTS_PER_MINUTE, 60_000);
  const allowTemplateRequest = createKeyRateCap(TEMPLATE_REQUESTS_PER_MINUTE, 60_000);
  const allowMemberChange = createKeyRateCap(MEMBER_CHANGES_PER_MINUTE, 60_000);
  const allowVisit = createKeyRateCap(VISITS_PER_MINUTE, 60_000);
  const allowPassword = createKeyRateCap(PASSWORDS_PER_MINUTE, 60_000);
  const allowAccess = createKeyRateCap(ACCESS_CHECKS_PER_MINUTE, 60_000);
  const allowComment = createKeyRateCap(COMMENTS_PER_MINUTE, 60_000);
  const ownerBytes = createByteBudget(OWNER_BYTES_PER_SECOND);
  const syncBytes = createByteBudget(options.syncBytes ?? SYNC_BYTES_PER_PERSON, SYNC_REQUEST_WINDOW_MS);
  const copies = createBoardCopies();
  // With auth off, everyone shares one id, so the owner limits stay out (ADR-0090).
  const checkBytes = ({ record }: AgentIdentity): void => {
    if (record.ownerId !== ANONYMOUS.userId && !ownerBytes.open(record.ownerId)) throw tooManyRequests();
  };

  /** Closes a board's sockets and event streams with the reset code, then unloads it (ADR-0078). */
  function closeBoard(documentName: string): void {
    // The reset wrote the new state, so an earlier failed store no longer holds the board (ADR-0092).
    unstored.delete(documentName);
    const document = hocuspocus.hocuspocus.documents.get(documentName);
    for (const connection of document?.getConnections() ?? []) connection.close(BOARD_RESET);
    events.closeBoard(documentName, BOARD_RESET.code, BOARD_RESET.reason);
    if (document && document.getConnectionsCount() === 0) {
      void hocuspocus.hocuspocus.unloadDocument(document).catch(() => undefined);
    }
  }
  /** Stores a loaded board now. The Hocuspocus queue keeps it in order, and a failure adds it to `unstored`. */
  async function storeLive(documentName: string): Promise<void> {
    const instance = hocuspocus.hocuspocus;
    const document = instance.documents.get(documentName);
    if (!document) return;
    await instance.storeDocumentHooks(
      document,
      {
        instance,
        document,
        documentName,
        clientsCount: document.getConnectionsCount(),
        lastContext: {},
        lastTransactionOrigin: { source: "local" },
      },
      true,
    );
  }
  const retrying = new Map<string, Promise<void>>();
  /**
   * Stores each board whose last store failed, and waits for the retries that already run. The Hocuspocus
   * retry skips a board with people on it, and their edits would wait for the last one to leave (ADR-0092).
   */
  async function storeUnstored(): Promise<void> {
    for (const name of unstored) {
      if (retrying.has(name) || history.resetting.has(name)) continue;
      retrying.set(name, storeLive(name).finally(() => retrying.delete(name)));
    }
    await Promise.all(retrying.values());
  }
  function logRetryFailure(err: unknown): void {
    logger.error({ reason: err instanceof Error ? err.message : "unknown" }, "store retry failed");
  }
  const history = createHistoryReset({
    settings: { ...DEFAULT_HISTORY, ...options.history },
    boards: {
      ...(boards.reset && {
        async reset(name: string, oldState: Uint8Array, newState: Uint8Array) {
          // A store that ends after the reset would write the old history back, or hold the board (ADR-0092).
          // The lock covers the whole store, so the board can unload once the reset closes it.
          await hocuspocus.hocuspocus.documents.get(name)?.saveMutex.waitForUnlock();
          await boards.reset?.(name, oldState, newState);
        },
      }),
    },
    logger,
    closeBoard,
    // Stores during the reset wrote nothing, and the board stayed loaded, so its document holds every edit.
    onFailed: (documentName) => void storeLive(documentName).catch(logRetryFailure),
  });

  /** Reads an agent token record. Undefined means revoked, expired, or gone. Throws AuthUnavailable. */
  async function liveRecord(tokenId: string): Promise<AgentIdentity["record"] | undefined> {
    const record = await agentTokens.get(tokenId).catch(() => {
      throw new AuthUnavailable();
    });
    return record !== null && record.revokedAt === null && record.expiresAt > new Date() ? record : undefined;
  }

  /** Checks an agent token's signature and its live record (ADR-0022). Throws Unauthorised. */
  async function identifyAgent(token: string): Promise<AgentIdentity> {
    if (!options.agentTokenSecret) throw new Unauthorised();
    const grant = await verifyAgentToken(options.agentTokenSecret, token);
    const record = await liveRecord(grant.tokenId);
    if (record?.ownerId !== grant.ownerId) throw new Unauthorised();
    return { record };
  }

  function agentUser(agent: AgentIdentity): ConnectionUser {
    return {
      userId: `agent:${agent.record.id}`,
      name: agent.record.name,
      agentTokenId: agent.record.id,
      ownerId: agent.record.ownerId,
      expiresAt: agent.record.expiresAt.getTime(),
    };
  }

  /** Opens a board for a person, who becomes its owner when it has no member (ADR-0093). Throws BoardRefused. */
  async function openAsPerson(person: ConnectionUser, documentName: string): Promise<BoardRole> {
    if (!members) return "member";
    const result = await members.open(documentName, person).catch(() => {
      throw new AuthUnavailable();
    });
    if (result === "not-a-member" || result === "too-many-boards") throw new BoardRefused(result);
    return result;
  }

  /** Takes the token of a person, or of a guest whose link the caller still checks (ADR-0143). */
  const checkVisitor = (token: string | undefined): Promise<ConnectionUser> => (isGuestToken(token) ? verifyGuest(options.agentTokenSecret, token) : checkToken(token));

  /** The open link behind a guest, or null once it closed, ended, or got another password. */
  async function linkOfGuest(documentName: string, user: ConnectionUser): Promise<BoardLink | null> {
    const link = (await links?.get(documentName)) ?? null;
    return link && link.id === user.link?.id && link.epoch === user.link.epoch && isOpen(link) ? link : null;
  }

  /** The role of a person or a guest now, or null. Never claims a board. */
  async function roleOf(documentName: string, user: ConnectionUser): Promise<BoardRole | null> {
    if (user.link) return (await linkOfGuest(documentName, user))?.role ?? null;
    return members ? members.role(documentName, user.userId) : "member";
  }

  async function authoriseGuest(token: string, documentName: string): Promise<{ user: ConnectionUser; readOnly: boolean }> {
    const user = await checkVisitor(token);
    const link = await linkOfGuest(documentName, user).catch(() => {
      throw new AuthUnavailable();
    });
    if (!link) throw new Unauthorised();
    return { user: { ...user, expiresAt: Math.min(user.expiresAt ?? Infinity, link.expiresAt?.getTime() ?? Infinity) }, readOnly: !canWrite(link.role) };
  }

  /** The person's role on each board of the list that they belong to. Throws AuthUnavailable. */
  function boardsOfPerson(from: MembershipStore, userId: string, documentNames: readonly string[]): Promise<Map<string, BoardRole>> {
    return from.rolesOf(userId, documentNames).catch(() => {
      throw new AuthUnavailable();
    });
  }

  /** The person's roles. Throws BoardRefused unless they belong to every board. Never claims one. */
  async function checkMember(userId: string, documentNames: readonly string[]): Promise<Map<string, BoardRole>> {
    if (!members) return new Map();
    const found = await boardsOfPerson(members, userId, documentNames);
    if (found.size !== new Set(documentNames).size) throw new BoardRefused("not-a-member");
    return found;
  }

  /** Checks an agent token for one board on the Hocuspocus WebSocket. */
  async function checkAgent(token: string, documentName: string): Promise<{ user: ConnectionUser; readOnly: boolean }> {
    const agent = await identifyAgent(token);
    if (!allowsBoard(agent.record, documentName)) throw new Unauthorised();
    const roles = await checkMember(agent.record.ownerId, [documentName]);
    return { user: agentUser(agent), readOnly: agent.record.access === "read" || (members !== undefined && !canWrite(roles.get(documentName))) };
  }

  /** Checks a person or agent token for one board. New and renewed tokens share it. */
  async function authorise(token: string, documentName: string): Promise<{ user: ConnectionUser; readOnly: boolean }> {
    if (isAgentToken(token)) return checkAgent(token, documentName);
    if (isGuestToken(token)) return authoriseGuest(token, documentName);
    const user = await checkToken(token);
    return { user, readOnly: !canWrite(await openAsPerson(user, documentName)) };
  }

  const sessions = new WeakMap<Connection, TokenSession>();
  /** The token session of a connection. A token message can arrive before `connected` runs, so either may start it. */
  function sessionOf(connection: Connection, socketId: string): TokenSession {
    const existing = sessions.get(connection);
    if (existing) return existing;
    const documentName = connection.document.name;
    const user = (connection.context as { user?: ConnectionUser }).user;
    // A token stops working at its expiry, also on a socket that stays open (ADR-0083).
    const session = createTokenSession({
      expiresAt: user?.expiresAt,
      async check(token) {
        const next = await authorise(token, documentName);
        // A renewal never switches the user, the agent token, or the access of a socket (ADR-0092).
        if (next.user.userId !== user?.userId || next.user.agentTokenId !== user.agentTokenId) throw new Unauthorised();
        if (next.readOnly !== connection.readOnly) throw new RoleChanged();
        return next.user.expiresAt;
      },
      onExpired() {
        logger.info({ documentName, socketId, reason: TOKEN_EXPIRED.reason }, "closed");
        connection.close(TOKEN_EXPIRED);
      },
      onRefused(err) {
        const close = err instanceof RoleChanged ? ROLE_CHANGED : err instanceof BoardRefused ? NOT_A_MEMBER : UNAUTHORISED;
        logger.warn({ documentName, socketId, reason: close.reason }, "closed");
        connection.close(close);
      },
      onUnavailable: () => warnOnce(connection, "token renewal not checked", { documentName, reason: AUTH_UNAVAILABLE.reason }),
    });
    sessions.set(connection, session);
    connection.onClose(() => session.end());
    return session;
  }

  /** Closes an agent connection. The board close leaves the socket open, so the agent would not see it (ADR-0042). */
  function closeAgent(connection: Connection, close: { code: number; reason: string }): void {
    connection.close(close);
    connection.webSocket.close(close.code, close.reason);
  }

  /**
   * Checks the agent token and the membership again once a connection joined the board, since a revoke or a
   * removal before that found no connection to close (ADR-0092, ADR-0093). A check that can't run gets two more
   * tries, since a page joins a closed board again only on a reload. A lasting outage then closes it too.
   */
  async function recheck(connection: Connection, user: ConnectionUser, retries = RECHECK_RETRY_MS): Promise<void> {
    let close = TOKEN_REVOKED;
    try {
      if (user.link) {
        const role = await roleOf(connection.document.name, user).catch(() => {
          throw new AuthUnavailable();
        });
        if (role !== null && canWrite(role) !== connection.readOnly) return;
        close = ROLE_CHANGED;
      } else if (user.agentTokenId === undefined || (await liveRecord(user.agentTokenId))) {
        const roles = await checkMember(user.ownerId ?? user.userId, [connection.document.name]);
        if (!holdsOldRole(connection, user, roles.get(connection.document.name))) return;
        close = ROLE_CHANGED;
      }
    } catch (err) {
      close = err instanceof BoardRefused ? NOT_A_MEMBER : AUTH_UNAVAILABLE;
    }
    if (!connection.document.hasConnection(connection)) return;
    const [wait, ...later] = retries;
    if (close === AUTH_UNAVAILABLE && wait !== undefined) {
      await delay(wait, undefined, { ref: false });
      if (connection.document.hasConnection(connection)) await recheck(connection, user, later);
      return;
    }
    logger.warn({ documentName: connection.document.name, reason: close.reason }, "closed");
    // A lost membership ends one board, so an agent keeps its other boards on the same socket.
    if (user.agentTokenId === undefined || close === NOT_A_MEMBER || close === ROLE_CHANGED) connection.close(close);
    else closeAgent(connection, close);
  }

  /** True for a viewer or commenter who can write, or a person who can't though they may. An agent token may be read-only by itself. */
  function holdsOldRole(connection: Connection, user: ConnectionUser, role: BoardRole | undefined): boolean {
    if (role === undefined) return false;
    return canWrite(role) ? connection.readOnly && user.agentTokenId === undefined : !connection.readOnly;
  }

  /** Closes the connections of a person whose role changed, and those of their agents. Each joins again with the new one. */
  function closeForRole(documentName: string, userId: string, stale: (connection: Connection, user: ConnectionUser) => boolean = () => true): void {
    for (const connection of hocuspocus.hocuspocus.documents.get(documentName)?.getConnections() ?? []) {
      const user = (connection.context as { user?: ConnectionUser }).user;
      if (user && (user.ownerId ?? user.userId) === userId && stale(connection, user)) connection.close(ROLE_CHANGED);
    }
  }

  /** Closes the connections of guests after their link changed. Each page enters again, if the link still lets it (ADR-0143). */
  function closeGuests(documentName: string): void {
    for (const connection of hocuspocus.hocuspocus.documents.get(documentName)?.getConnections() ?? []) {
      if ((connection.context as { user?: ConnectionUser }).user?.link) connection.close(ROLE_CHANGED);
    }
  }

  /** Closes the link of a deleted board. PostgreSQL did it with the board already. */
  async function closeLink(documentName: string): Promise<void> {
    await links?.close(documentName).catch(() => logger.error({ documentName }, "link of a deleted board stays"));
    closeGuests(documentName);
  }

  /** Closes a former member's connections to one board, and those of their agent tokens (ADR-0093). */
  function closeMember(documentName: string, userId: string): void {
    events.closeOwner(documentName, userId, NOT_A_MEMBER.code, NOT_A_MEMBER.reason);
    for (const connection of hocuspocus.hocuspocus.documents.get(documentName)?.getConnections() ?? []) {
      const user = (connection.context as { user?: ConnectionUser }).user;
      if ((user?.ownerId ?? user?.userId) === userId) connection.close(NOT_A_MEMBER);
    }
  }

  /** Ends the board connections and the voice of a person whom this server removed (ADR-0103). */
  function removeMember(documentName: string, userId: string): void {
    closeMember(documentName, userId);
    // The other servers of the database close their own connections, but one call to the service is enough.
    options.proximity?.remove(documentName, userId, async () => (await members?.role(documentName, userId)) !== null);
  }

  /** The titles of boards. An open board knows its own best, since a store can wait for some seconds. */
  async function boardSummaries(names: readonly string[]): Promise<Map<string, BoardSummary>> {
    const found = new Map(await boards.summaries?.(names));
    for (const name of names) {
      const document = hocuspocus.hocuspocus.documents.get(name);
      const known = found.get(name);
      if (document) found.set(name, { ...known, title: readTitle(document), updatedAt: known?.updatedAt ?? new Date() });
    }
    return found;
  }

  /** Reads a board from the store. `onSize` hears how large it is, and may refuse it. */
  async function readStored<T>(documentName: string, view: (doc: Y.Doc) => T, onSize?: (bytes: number) => void): Promise<T> {
    const state = await boards.fetch(documentName);
    if (state) onSize?.(state.byteLength);
    const doc = new Y.Doc();
    try {
      if (state) Y.applyUpdate(doc, state);
      return view(doc);
    } finally {
      doc.destroy();
    }
  }

  const viewBoard = async <T>(documentName: string, view: (doc: Y.Doc) => T): Promise<T> => {
    const loaded = hocuspocus.hocuspocus.documents.get(documentName);
    return loaded ? view(loaded) : readStored(documentName, view);
  };

  /** Board reads and edits for the agent routes (ADR-0023). */
  const boardAccess: BoardAccess = {
    async read(documentName, agent, view, weigh) {
      checkBytes(agent);
      const { ownerId } = agent.record;
      const loaded = hocuspocus.hocuspocus.documents.get(documentName);
      if (loaded) {
        const value = view(loaded);
        ownerBytes.charge(ownerId, weigh(value));
        return value;
      }
      return readStored(documentName, view, (size) => {
        // Parallel reads all pass the first check while the store answers.
        checkBytes(agent);
        ownerBytes.charge(ownerId, size);
      });
    },
    edit: (documentName, agent, change) => editAs(documentName, agentUser(agent), change),
  };

  /** Who pays for the work of a connection: the owner of an agent, the link of a guest, or the person. */
  const payerOf = (user: ConnectionUser): string => (user.link ? `link:${user.link.id}` : (user.ownerId ?? user.userId));

  /** Changes a board in the name of a person, a guest, or an agent. */
  async function editAs<T>(documentName: string, user: ConnectionUser, change: (doc: Y.Doc) => T): Promise<T> {
    const payer = payerOf(user);
    const checkPayer = () => {
      // With auth off, everyone shares one id, so the limits of a person stay out (ADR-0090).
      if (payer !== ANONYMOUS.userId && !ownerBytes.open(payer)) throw tooManyRequests();
    };
    if (history.resetting.has(documentName)) throw new RouteError(409, BOARD_RESET.reason);
    // An edit past the budget doesn't load the board either.
    checkPayer();
    const connection = await hocuspocus.hocuspocus.openDirectConnection(documentName, { user });
    try {
      return await applyAgentEdit(copies, change, {
        isResetting: () => history.resetting.has(documentName),
        beforeCopy: checkPayer,
        onCost: (bytes) => ownerBytes.charge(payer, bytes),
        allowsSize,
        transact: (apply) => connection.transact(apply),
        onTooLarge: () => logger.warn({ documentName, reason: BOARD_TOO_LARGE.reason }, "refused"),
      });
    } finally {
      // The board stays loaded until its store ran, as after a person's edit. More edits then share one store (ADR-0129).
      await connection.disconnect({ unloadImmediately: false });
    }
  }

  /** Closes every open connection and event stream of a revoked agent token. */
  function closeAgentConnections(tokenId: string): void {
    events.closeToken(tokenId, TOKEN_REVOKED.code, TOKEN_REVOKED.reason);
    for (const document of hocuspocus.hocuspocus.documents.values()) {
      for (const connection of document.getConnections()) {
        if ((connection.context as { user?: ConnectionUser }).user?.agentTokenId !== tokenId) continue;
        closeAgent(connection, TOKEN_REVOKED);
      }
    }
  }

  /**
   * Checks the token and the membership behind every open connection and stream, and closes those that lost
   * their right (ADR-0099). A connection that joins meanwhile runs its own check. Throws AuthUnavailable.
   */
  async function checkAll(close: (documentName: string, userId: string) => void = closeMember): Promise<void> {
    const tokenIds = new Set<string>();
    const boardsOf = new Map<string, Set<string>>();
    const add = (documentName: string, userId: string, tokenId?: string): void => {
      if (tokenId !== undefined) tokenIds.add(tokenId);
      boardsOf.set(userId, (boardsOf.get(userId) ?? new Set()).add(documentName));
    };
    for (const { documentName, ownerId, tokenId } of events.open()) add(documentName, ownerId, tokenId);
    for (const document of hocuspocus.hocuspocus.documents.values()) {
      for (const connection of document.getConnections()) {
        const user = (connection.context as { user?: ConnectionUser }).user;
        if (user && !user.link) add(document.name, user.ownerId ?? user.userId, user.agentTokenId);
      }
    }
    for (const tokenId of tokenIds) if (!(await liveRecord(tokenId))) closeAgentConnections(tokenId);
    if (!members) return;
    for (const document of hocuspocus.hocuspocus.documents.values()) {
      for (const connection of document.getConnections()) {
        const user = (connection.context as { user?: ConnectionUser }).user;
        if (!user?.link) continue;
        const role = await roleOf(document.name, user).catch(() => {
          throw new AuthUnavailable();
        });
        if (role === null || canWrite(role) === connection.readOnly) connection.close(ROLE_CHANGED);
      }
    }
    for (const [userId, names] of boardsOf) {
      const roles = await boardsOfPerson(members, userId, [...names]);
      for (const name of names) {
        if (!roles.has(name)) close(name, userId);
        else closeForRole(name, userId, (connection, user) => holdsOldRole(connection, user, roles.get(name)));
      }
    }
  }

  let checking: Promise<void> | undefined;
  let checkAgain = false;
  /** Checks each open connection after a space changed. Changes meanwhile share one more run, and a failed run gets another try. */
  function checkSpaces(): void {
    if (checking) {
      checkAgain = true;
      return;
    }
    checking = checkAll(removeMember)
      .catch(async () => {
        logger.error("space change not checked");
        checkAgain = true;
        await delay(SPACE_RETRY_MS, undefined, { ref: false });
      })
      .finally(() => {
        checking = undefined;
        if (!checkAgain || stopping) return;
        checkAgain = false;
        checkSpaces();
      });
  }

  const boardRoutes: BoardRouteOptions = {
    secret: options.agentTokenSecret,
    allowedOrigins,
    logger,
    identify: identifyAgent,
    checkOwner: async (agent, documentName) => !members || canWrite((await checkMember(agent.record.ownerId, [documentName])).get(documentName)),
    allowRequest: ({ record }) =>
      allowAgentRequest(record.id) && (record.ownerId === ANONYMOUS.userId || allowOwnerRequest(record.ownerId)),
    boards: boardAccess,
  };
  const events = createEventStreams({
    routes: boardRoutes,
    logger,
    isResetting: (documentName) => history.resetting.has(documentName),
    follow(documentName, agent) {
      const open = async () => {
        // A direct connection keeps the board loaded while the stream follows it.
        const connection = await hocuspocus.hocuspocus.openDirectConnection(documentName, { user: agentUser(agent) });
        if (!connection.document) throw new Error("direct connection closed");
        return { doc: connection.document, close: () => connection.disconnect() };
      };
      return followUnlessResetting(open, () => history.resetting.has(documentName));
    },
  });

  const hocuspocus = new Server({
    port: options.port,
    address: options.host ?? "127.0.0.1",
    websocketOptions: { maxPayload: maxBoardBytes + PAYLOAD_MARGIN_BYTES },
    quiet: true,
    debounce: options.storeDebounceMs ?? DEBOUNCE_MS,
    maxDebounce: MAX_DEBOUNCE_MS,
    // The last person to leave stores the board at once, and it leaves memory (ADR-0098).
    unloadImmediately: true,
    extensions: [
      new Database({
        fetch: ({ documentName }) => boards.fetch(documentName),
        async store({ documentName, state }) {
          // A reset archives the old history, so an unload must not write it back over the new state.
          if (history.resetting.has(documentName)) return;
          await storeBoard(documentName, state);
          const document = hocuspocus.hocuspocus.documents.get(documentName);
          if (document) {
            history.afterStore(documentName, document, state.byteLength).catch((err: unknown) => {
              logger.error({ documentName, reason: err instanceof Error ? err.message : "unknown" }, "history check failed");
            });
          }
        },
      }),
    ],
    afterLoadDocument({ document }) {
      // Runs before any client or agent reaches the board, so the record is still the stored one (ADR-0092).
      history.retiredOf(document);
      watch?.follow(document);
      deeds?.follow(document);
      return Promise.resolve();
    },
    beforeUnloadDocument({ documentName }) {
      // A reset may still fail, and only the live document holds the edits since the last store (ADR-0092).
      if (history.isStoring(documentName)) return Promise.reject(new Error("board resets"));
      // Hocuspocus drops a failed store on unload, so an unstored board stays until a retry works.
      if (!stopping && unstored.has(documentName)) return Promise.reject(new Error("board not stored"));
      return Promise.resolve();
    },
    afterUnloadDocument({ documentName }) {
      history.forget(documentName);
      return Promise.resolve();
    },
    onChange({ documentName, document, context }) {
      history.noteChange(documentName);
      const { user } = (context as { user?: ConnectionUser } | undefined) ?? {};
      watch?.changed(documentName, document, user);
      deeds?.changed(document, user);
      return Promise.resolve();
    },
    stopOnSignals: false,
    async onRequest({ request, response }) {
      const path = pathOf(request);
      if (path === HEALTH_PATH) {
        if (request.method === "GET" || request.method === "HEAD") {
          response.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
          response.end(request.method === "GET" ? "ok" : undefined);
        } else {
          sendError(response, new RouteError(405, "method-not-allowed"));
        }
        // Hocuspocus treats a falsy rejection as "response sent".
        return responseSent();
      }
      const handled = await handleTokenRoute(request, response, {
        secret: options.agentTokenSecret,
        store: agentTokens,
        checkPerson: checkToken,
        allowedOrigins,
        logger,
        checkBoards: async (userId, boardIds) => {
          await checkMember(userId, boardIds.map((id) => `board:${id}`));
        },
        onRevoke: closeAgentConnections,
      });
      if (handled) return responseSent();
      const memberRoutes = { members, checkPerson: checkToken, allowedOrigins, allowChange: allowMemberChange, logger, onRemove: removeMember, onRoleChange: closeForRole, onDelete: closeLink };
      const listRoute = { members, checkPerson: checkToken, allowedOrigins, allowRequest: allowBoardList, logger, summaries: boardSummaries, stars, spaces };
      if (await handleBoardListRoute(request, response, listRoute)) return responseSent();
      if (notices && (await handleNoticeRoute(request, response, { ...listRoute, allowRequest: allowNoticeRequest, notices, mail }))) return responseSent();
      if (templates && (await handleTemplateRoute(request, response, { ...listRoute, allowRequest: allowTemplateRequest, templates }))) return responseSent();
      const personRoute = { members, checkPerson: checkToken, allowedOrigins, allowRequest: (userId: string, changes: boolean) => (changes ? allowSpaceChange : allowBoardList)(userId), logger };
      if (spaces && (await handleSpaceRoute(request, response, { ...personRoute, spaces, onChange: checkSpaces }))) return responseSent();
      if (spaces && templates && (await handleSpaceTemplateRoute(request, response, { ...listRoute, allowRequest: allowTemplateRequest, templates, spaces }))) return responseSent();
      if (await handleMailRoute(request, response, { ...personRoute, mail })) return responseSent();
      if (activity && followers) {
        const listed = { ...activity, list: (name: string) => keepActivity(name, hocuspocus.hocuspocus.documents.get(name)).then(() => activity.list(name)) };
        if (await handleActivityRoute(request, response, { ...personRoute, activity: listed, followers })) return responseSent();
      }
      const search = async (names: readonly string[], words: readonly string[], limit: number) => (await boards.search?.(names, words, limit)) ?? [];
      if (stars && (await handleShelfRoute(request, response, { ...personRoute, stars, summaries: boardSummaries, search, keptMs: DELETED_BOARD_MS }))) return responseSent();
      if (await handleFileRoute(request, response, { ...personRoute, allowRequest: allowFileRead, view: viewBoard })) return responseSent();
      if (await handleMemberRoute(request, response, memberRoutes)) return responseSent();
      const visitorRoutes = { checkVisitor, roleOf, allowedOrigins, logger };
      const linkRoutes = { ...visitorRoutes, links, secret: options.agentTokenSecret, allowChange: allowMemberChange, allowAccess, allowVisit, allowPassword, onChange: closeGuests };
      if (await handleLinkRoute(request, response, linkRoutes)) return responseSent();
      if (await handleThreadRoute(request, response, { ...visitorRoutes, allowRequest: allowComment, edit: editAs })) return responseSent();
      const pictureRoutes = {
        pictures,
        checkVisitor,
        roleOf: members && roleOf,
        allowedOrigins,
        // The guests of one link share the room for new pictures.
        allowRequest: (user: ConnectionUser, method: string) => (method === "POST" ? allowPictureAdd(payerOf(user)) : allowPictureRead(user.userId)),
        logger,
      };
      if (await handlePictureRoute(request, response, pictureRoutes)) return responseSent();
      const walkRoutes = {
        checkVisitor,
        roleOf: members && roleOf,
        allowedOrigins,
        allowRequest: (user: ConnectionUser, reads: boolean) => (reads ? allowWalkRead(user.userId) : allowWalkChange(payerOf(user))),
        logger,
      };
      if (walks && (await handleWalkRoute(request, response, { ...walkRoutes, walks }))) return responseSent();
      const mediaRoutes = { ...walkRoutes, previews, allowRequest: (user: ConnectionUser, kind: "read" | "change" | "preview") => allowMedia[kind](kind === "read" ? user.userId : payerOf(user)) };
      if (media && (await handleMediaRoute(request, response, { ...mediaRoutes, media }))) return responseSent();
      const versionRoutes = {
        versions,
        members,
        checkPerson: checkToken,
        allowedOrigins,
        allowRequest: allowVersionRequest,
        // An open board holds more than its last store.
        current: async (documentName: string) => {
          const document = hocuspocus.hocuspocus.documents.get(documentName);
          return document ? Y.encodeStateAsUpdate(document) : boards.fetch(documentName);
        },
        logger,
      };
      if (await handleVersionRoute(request, response, versionRoutes)) return responseSent();
      const ticketRoute = {
        proximity: options.proximity,
        members,
        checkPerson: checkToken,
        allowedOrigins,
        allowRequest: allowSpaceTicket,
        logger,
      };
      if (await handleSpaceTicketRoute(request, response, ticketRoute)) return responseSent();
      if (await handleBoardRoute(request, response, boardRoutes)) return responseSent();
      if (await handleItemRoute(request, response, boardRoutes)) return responseSent();
      // No route took the path. Under /api/, a client gets JSON, not the Hocuspocus welcome text.
      if (path === API_PREFIX.slice(0, -1) || path.startsWith(API_PREFIX)) {
        sendError(response, new RouteError(404, "not-found"));
        return responseSent();
      }
    },
    async onUpgrade({ request, socket, head }) {
      // Hocuspocus skips its own upgrade on a falsy rejection, so the stream keeps the socket.
      const stream = socket as Duplex;
      // Node drops the socket's error listener on upgrade. A client reset would otherwise end the process.
      stream.on("error", () => stream.destroy());
      if (await events.upgrade(request, stream, head as Buffer)) return responseSent();
      // Board sync uses the root path. The API prefix belongs to the agent routes (ADR-0054).
      const path = pathOf(request);
      if (path === API_PREFIX.slice(0, -1) || path.startsWith(API_PREFIX)) {
        refuseUpgrade(stream, new RouteError(404, "not-found"));
        return responseSent();
      }
    },
    async onAuthenticate({ documentName, requestHeaders, token, connectionConfig }): Promise<{ user: ConnectionUser }> {
      const origin = requestHeaders.get("origin");
      if (origin !== null && !allowedOrigins.has(origin)) {
        logger.warn({ origin: origin.slice(0, LOG_NAME_LIMIT) }, "refused");
        throw new Refusal({ reason: "origin-not-allowed" });
      }
      // A board stays refused until its old history unloads, so no client rejoins it (ADR-0078).
      if (history.resetting.has(documentName)) throw new Refusal({ reason: BOARD_RESET.reason });
      if (!BOARD_NAME_PATTERN.test(documentName)) {
        logger.warn({ documentName: documentName.slice(0, LOG_NAME_LIMIT) }, "refused");
        throw new Refusal({ reason: "invalid-board-name" });
      }
      try {
        // Runs before the document loads, so a refused client never reaches it.
        const { user, readOnly } = await authorise(token, documentName);
        // Hocuspocus drops every document update from a read-only connection.
        if (readOnly) connectionConfig.readOnly = true;
        return { user };
      } catch (err) {
        const reason = err instanceof AuthUnavailable ? "auth-unavailable" : err instanceof BoardRefused ? err.reason : "unauthorised";
        logger.warn({ documentName, reason }, "refused");
        throw new Refusal({ reason });
      }
    },
    beforeHandleAwareness({ connection, document, context, documentName, states, removedClients }) {
      const user = context as { user?: ConnectionUser } | undefined;
      stampPresence({ connection, document, context: user, documentName, states, removedClients });
      return Promise.resolve();
    },
    beforeSync({ connection, context, document, documentName, type, payload }) {
      if (type === SYNC_STEP_1) {
        // The check runs before Hocuspocus encodes the whole board for the reply (ADR-0090).
        const user = (context as { user?: ConnectionUser } | undefined)?.user ?? ANONYMOUS;
        const reason = checkSyncRequest(connection.webSocket as { bufferedAmount?: number }, user.ownerId ?? user.userId);
        if (reason === undefined) return Promise.resolve();
        warnOnce(connection, "refused", { documentName, reason });
        return Promise.reject(new Refusal({ code: RATE_LIMITED_CODE, reason }));
      }
      if (type !== SYNC_STEP_2 && type !== SYNC_UPDATE) return Promise.resolve();
      // Each update costs time even when the board refuses it or holds it already (ADR-0130).
      const sender = (context as { user?: ConnectionUser } | undefined)?.user ?? ANONYMOUS;
      const senderId = payerOf(sender);
      if (senderId !== ANONYMOUS.userId) {
        if (!syncBytes.open(senderId)) {
          warnOnce(connection, "refused", { documentName, reason: "sync-rate-limited" });
          return Promise.reject(new Refusal({ code: RATE_LIMITED_CODE, reason: "sync-rate-limited" }));
        }
        syncBytes.charge(senderId, payload.byteLength);
      }
      if (history.resetting.has(documentName)) {
        warnOnce(connection, "refused", { documentName, reason: BOARD_RESET.reason });
        return Promise.reject(new Refusal(BOARD_RESET));
      }
      const retired = history.retiredOf(document);
      if (retired.size > 0 && holdsRetired(payload, retired)) {
        warnOnce(connection, "refused", { documentName, reason: BOARD_RESET.reason });
        return Promise.reject(new Refusal(BOARD_RESET));
      }
      if (allowsSize(document, payload)) return Promise.resolve();
      warnOnce(connection, "refused", { documentName, reason: BOARD_TOO_LARGE.reason });
      // Hocuspocus drops the message and closes this connection with the thrown code and reason.
      return Promise.reject(new Refusal(BOARD_TOO_LARGE));
    },
    connected({ connection, documentName, socketId, context }) {
      const user = (context as { user?: ConnectionUser }).user;
      logger.info({ documentName, socketId, userId: user?.userId }, "connect");
      // A queued message may have closed the connection already. Then no close would end the session.
      if (!connection.document.hasConnection(connection)) return Promise.resolve();
      // Each socket and each person hold a capped number of board connections (ADR-0090).
      const person = user === undefined || user.userId === ANONYMOUS.userId ? undefined : (user.ownerId ?? user.userId);
      const socketFits = socketConnections.open(socketId);
      const personFits = person === undefined || personConnections.open(person);
      const guestFits = !user?.link || guestConnections.open(user.link.id);
      connection.onClose(() => {
        socketConnections.close(socketId);
        if (person !== undefined) personConnections.close(person);
        if (user?.link) guestConnections.close(user.link.id);
      });
      if (!socketFits || !personFits || !guestFits) {
        logger.warn({ documentName, socketId, reason: "too-many-connections" }, "refused");
        connection.close({ code: RATE_LIMITED_CODE, reason: "too-many-connections" });
        return Promise.resolve();
      }
      sessionOf(connection, socketId);
      if (user) void recheck(connection, user);
      return Promise.resolve();
    },
    onTokenSync({ connection, socketId, token }) {
      if (connection.document.hasConnection(connection)) sessionOf(connection, socketId).renew(token);
      return Promise.resolve();
    },
    onDisconnect({ documentName, socketId, clientsCount }) {
      logger.info({ documentName, socketId, clientsCount }, "disconnect");
      return Promise.resolve();
    },
  });

  const retry = setInterval(() => void storeUnstored().catch(logRetryFailure), options.storeRetryMs ?? STORE_RETRY_MS);
  retry.unref();
  /** Erases boards that people deleted long ago, and the records of old tokens. A failed run waits for the next one. */
  async function purge(): Promise<void> {
    try {
      const count = await store?.purge?.(new Date(Date.now() - DELETED_BOARD_MS));
      if (count) logger.info({ count }, "deleted boards erased");
      await notices?.expire(new Date(Date.now() - NOTICE_MS));
      await activity?.expire(new Date(Date.now() - ACTIVITY_MS));
      await media?.sweep(new Date(Date.now() - MEDIA_WAIT_MS));
      await mail?.forget(new Date(Date.now() - ADDRESS_MS));
      const tokens = await agentTokens.forgetExpired(new Date(Date.now() - KEPT_TOKEN_MS));
      if (tokens) logger.info({ count: tokens }, "old token records erased");
    } catch (err) {
      logger.error({ reason: err instanceof Error ? err.message : "unknown" }, "purge failed");
    }
  }
  /** Gives each board from before ADR-0147 its digest, one at a time, so that people wait for none of it. */
  async function digestOld(): Promise<void> {
    try {
      for (let name = await store?.undigested?.(); name && !stopping; name = await store?.undigested?.()) {
        const document = new Y.Doc();
        try {
          Y.applyUpdate(document, (await store?.fetch(name)) ?? new Uint8Array([0, 0]));
        } catch {
          logger.warn({ documentName: name }, "a stored board can't be read");
        }
        // An empty digest marks a board that has none to give.
        await store?.setDigest?.(name, digestIn(document, name) ?? NO_DIGEST);
        document.destroy();
        await delay(DIGEST_REST_MS, undefined, { ref: false });
      }
    } catch (err) {
      // The next start goes on. A board that someone changes gets its digest with the store.
      if (!stopping) logger.error({ reason: err instanceof Error ? err.message : "unknown" }, "old boards have no digest yet");
    }
  }
  const purges = setInterval(() => void purge(), PURGE_EVERY_MS);
  purges.unref();
  const letters = options.mail && mail && members && createNewsMail({ settings: options.mail, mail, members, summaries: boardSummaries, send: createSender(options.mail, logger), logger });
  let stopListening: (() => Promise<void>) | undefined;

  return {
    get port() {
      return hocuspocus.address.port;
    },
    async listen() {
      // Revokes and removals of other servers on the same database (ADR-0099).
      stopListening = await store?.listen?.({ onRevoke: closeAgentConnections, onRemove: closeMember, onRoleChange: closeForRole, onLinkChange: closeGuests, onSpaces: checkSpaces, checkAll });
      await hocuspocus.listen();
      await purge();
      void digestOld();
      letters?.start();
    },
    historyResets: () => history.count(),
    openBoards: () => hocuspocus.hocuspocus.getDocumentsCount(),
    async destroy() {
      stopping = true;
      clearInterval(retry);
      clearInterval(purges);
      await letters?.stop();
      await stopListening?.();
      events.closeAll();
      // A running reset may fail, and its live document then still needs a store (ADR-0092).
      await history.close();
      // The Hocuspocus stop unloads a board without a store when no store is due.
      await storeUnstored().catch(logRetryFailure);
      // A removal that hasn't reached the voice service gets a last try while the server stops (ADR-0103).
      await Promise.all([hocuspocus.destroy(), options.proximity?.close()]);
      await watch?.idle();
      return [...unstored];
    },
  };
}
