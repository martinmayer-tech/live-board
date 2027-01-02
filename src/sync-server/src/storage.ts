import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import type { Logger } from "pino";
import type { AgentAccess, AgentTokenRecord } from "./agent-tokens.ts";
import type { BoardLink, LinkStore } from "./links.ts";
import { canWrite, MAX_MEMBERS, MAX_OPEN_INVITES, MAX_OWNED_BOARDS, memberName, type BoardRole, type GivenRole, type MembershipStore } from "./membership.ts";
import { MAX_BOARD_PICTURE_BYTES, type PictureStore } from "./pictures.ts";
import { listenForRevocations, REVOCATION_CHANNEL, type RevocationHandlers } from "./revocations.ts";
import { MAX_LISTED_TOKENS, type AgentTokenStore } from "./token-store.ts";
import { MAX_TEMPLATES, type TemplateStore } from "./templates.ts";
import { MAX_NOTICES, type Notice, type NoticeStore } from "./notices.ts";
import { expiredVersions, MAX_NAMED_VERSIONS, VERSION_EVERY_MS, type BoardVersion, type VersionStore } from "./versions.ts";
import { MAX_WALKS, type WalkStore } from "./walks.ts";

const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));
const MIGRATION_FILE = /^(\d{4})-[a-z0-9-]+\.sql$/;
// Any fixed key works. It must stay the same across releases.
const MIGRATION_LOCK_KEY = 7_340_021;

export interface BoardSummary {
  title: string;
  updatedAt: Date;
}

/** The PostgreSQL store for board state, board members, pictures, and agent token records. `sync-server` owns every table. */
export interface BoardStore {
  fetch(name: string): Promise<Uint8Array | null>;
  /** `title` is the title inside the state, for a list that opens no board (ADR-0121). */
  store(name: string, state: Uint8Array, title?: string): Promise<void>;
  /** The title and the last change of each stored board. Optional for stores that predate titles. */
  summaries?(names: readonly string[]): Promise<Map<string, BoardSummary>>;
  /** Archives `oldState` and stores `newState` in one transaction (ADR-0078). Optional for stores that predate resets. */
  reset?(name: string, oldState: Uint8Array, newState: Uint8Array): Promise<void>;
  /** Erases what is left of the boards that people deleted before a time, and returns their number (ADR-0125). Optional for stores that predate it. */
  purge?(before: Date): Promise<number>;
  agentTokens: AgentTokenStore;
  /** Who may open each board (ADR-0093). */
  members: MembershipStore;
  /** The pictures of each board (ADR-0120). Optional for stores that predate them. */
  pictures?: PictureStore;
  /** Older states of each board (ADR-0133). Optional for stores that predate them. */
  versions?: VersionStore;
  /** Comments that people haven't seen yet (ADR-0137). */
  notices?: NoticeStore;
  /** The templates that people keep (ADR-0139). Optional for stores that predate them. */
  templates?: TemplateStore;
  /** The open link of each board (ADR-0143). Optional for stores that predate them. */
  links?: LinkStore;
  /** Recorded walks through each board (ADR-0146). Optional for stores that predate them. */
  walks?: WalkStore;
  /** Reports revokes and removals of every server on this database (ADR-0099). The result stops it. */
  listen?(handlers: RevocationHandlers): Promise<() => Promise<void>>;
  close(): Promise<void>;
}

interface TokenRow {
  id: string;
  owner_id: string;
  name: string;
  boards: string[];
  access: AgentAccess;
  created_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
}

const TOKEN_COLUMNS = "id, owner_id, name, boards, access, created_at, expires_at, revoked_at";

function tokenRecord(row: TokenRow): AgentTokenRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    boards: row.boards,
    access: row.access,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
  };
}

function postgresTokenStore(pool: pg.Pool): AgentTokenStore {
  return {
    async create(record) {
      await pool.query(
        `INSERT INTO agent_tokens (${TOKEN_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [record.id, record.ownerId, record.name, record.boards, record.access, record.createdAt, record.expiresAt, record.revokedAt],
      );
    },
    async createUnderCap(record, max) {
      // The owner lock lasts until the transaction ends, so parallel issues count one at a time.
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [record.ownerId]);
        const live = await client.query<{ count: string }>(
          "SELECT count(*) FROM agent_tokens WHERE owner_id = $1 AND revoked_at IS NULL AND expires_at > $2",
          [record.ownerId, record.createdAt],
        );
        if (Number(live.rows[0]?.count ?? 0) >= max) {
          await client.query("ROLLBACK");
          return false;
        }
        await client.query(
          `INSERT INTO agent_tokens (${TOKEN_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [record.id, record.ownerId, record.name, record.boards, record.access, record.createdAt, record.expiresAt, record.revokedAt],
        );
        await client.query("COMMIT");
        return true;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async list(ownerId, now = new Date()) {
      const result = await pool.query<TokenRow>(
        `SELECT ${TOKEN_COLUMNS} FROM agent_tokens WHERE owner_id = $1
         ORDER BY (revoked_at IS NULL AND expires_at > $2) DESC, created_at DESC LIMIT $3`,
        [ownerId, now, MAX_LISTED_TOKENS],
      );
      return result.rows.map(tokenRecord);
    },
    async get(id) {
      const result = await pool.query<TokenRow>(`SELECT ${TOKEN_COLUMNS} FROM agent_tokens WHERE id = $1`, [id]);
      const row = result.rows[0];
      return row ? tokenRecord(row) : null;
    },
    async revoke(ownerId, id, now = new Date()) {
      // One statement, so the notice goes out exactly when the revoke commits (ADR-0099).
      const result = await pool.query(
        `WITH revoked AS (
           UPDATE agent_tokens SET revoked_at = $3 WHERE id = $1 AND owner_id = $2 AND revoked_at IS NULL RETURNING id
         ) SELECT pg_notify($4, json_build_object('tokenId', id)::text) FROM revoked`,
        [id, ownerId, now, REVOCATION_CHANNEL],
      );
      return result.rowCount === 1;
    },
    async countLive(ownerId, now = new Date()) {
      const result = await pool.query<{ count: string }>(
        "SELECT count(*) FROM agent_tokens WHERE owner_id = $1 AND revoked_at IS NULL AND expires_at > $2",
        [ownerId, now],
      );
      return Number(result.rows[0]?.count ?? 0);
    },
    async forgetExpired(before) {
      return (await pool.query("DELETE FROM agent_tokens WHERE expires_at < $1", [before])).rowCount ?? 0;
    },
  };
}

/** Runs `work` in one transaction. A false result or an error rolls it back. */
async function transact<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<{ commit: boolean; result: T }>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { commit, result } = await work(client);
    await client.query(commit ? "COMMIT" : "ROLLBACK");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/** Waits for other changes under the same key, a board name or an account. The lock lasts until the transaction ends. */
async function lockKey(client: pg.PoolClient, key: string): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
}

function postgresMembership(pool: pg.Pool): MembershipStore {
  const roleSql = "SELECT role FROM board_members WHERE board = $1 AND user_id = $2";
  const role = async (board: string, userId: string): Promise<BoardRole | null> => {
    const result = await pool.query<{ role: BoardRole }>(roleSql, [board, userId]);
    return result.rows[0]?.role ?? null;
  };
  return {
    role,
    async open(board, person) {
      const known = await role(board, person.userId);
      if (known) return known;
      // The unique owner index lets one of two parallel claims in, and the other inserts nothing.
      const claimed = await transact(pool, async (client) => {
        // The account lock makes parallel claims of one person count one at a time.
        await lockKey(client, person.userId);
        const inserted = await client.query(
          `INSERT INTO board_members (board, user_id, name, role)
           SELECT $1, $2, $3, 'owner'
           WHERE NOT EXISTS (SELECT 1 FROM board_members WHERE board = $1)
             AND NOT EXISTS (SELECT 1 FROM board_deletions WHERE board = $1)
             AND (SELECT count(*) FROM board_members WHERE user_id = $2 AND role = 'owner') < $4
           ON CONFLICT DO NOTHING`,
          [board, person.userId, memberName(person.name), MAX_OWNED_BOARDS],
        );
        return { commit: true, result: inserted.rowCount === 1 };
      });
      if (claimed) return "owner";
      // Another tab of the same person may have claimed the board meanwhile.
      const first = await pool.query<{ user_id: string; role: BoardRole }>(
        "SELECT user_id, role FROM board_members WHERE board = $1 ORDER BY (user_id = $2) DESC LIMIT 1",
        [board, person.userId],
      );
      const row = first.rows[0];
      if (!row) return (await pool.query("SELECT 1 FROM board_deletions WHERE board = $1", [board])).rowCount ? "not-a-member" : "too-many-boards";
      return row.user_id === person.userId ? row.role : "not-a-member";
    },
    async rolesOf(userId, boards) {
      const result = await pool.query<{ board: string; role: BoardRole }>("SELECT board, role FROM board_members WHERE user_id = $1 AND board = ANY($2)", [
        userId,
        boards,
      ]);
      return new Map(result.rows.map((row) => [row.board, row.role]));
    },
    async boardsOf(userId) {
      const result = await pool.query<{ board: string; role: BoardRole }>("SELECT board, role FROM board_members WHERE user_id = $1 ORDER BY added_at DESC, board", [userId]);
      return result.rows;
    },
    async setRole(board, userId, role) {
      // One statement, so the notice goes out exactly when the change commits (ADR-0099).
      const result = await pool.query(
        `WITH changed AS (
           UPDATE board_members SET role = $3 WHERE board = $1 AND user_id = $2 AND role <> 'owner' RETURNING user_id
         ) SELECT pg_notify($4, $5) FROM changed`,
        [board, userId, role, REVOCATION_CHANNEL, JSON.stringify({ board, userId, changed: true })],
      );
      return result.rowCount === 1;
    },
    transfer(board, ownerId, userId) {
      return transact<GivenRole | "not-owner" | "not-found" | "too-many-boards">(pool, async (client) => {
        // The account lock makes the count of owned boards hold against a claim in the same moment.
        await lockKey(client, userId);
        await lockKey(client, board);
        const found = await client.query<{ user_id: string; role: BoardRole }>("SELECT user_id, role FROM board_members WHERE board = $1 AND user_id = ANY($2)", [board, [ownerId, userId]]);
        const roleOf = (id: string) => found.rows.find((row) => row.user_id === id)?.role;
        if (roleOf(ownerId) !== "owner") return { commit: false, result: "not-owner" };
        const before = roleOf(userId);
        if (!before || before === "owner") return { commit: false, result: "not-found" };
        const owned = await client.query<{ count: string }>("SELECT count(*) FROM board_members WHERE user_id = $1 AND role = 'owner'", [userId]);
        if (Number(owned.rows[0]?.count) >= MAX_OWNED_BOARDS) return { commit: false, result: "too-many-boards" };
        // The unique owner index allows one owner at each moment, so the old one steps back first.
        await client.query("UPDATE board_members SET role = 'member' WHERE board = $1 AND user_id = $2", [board, ownerId]);
        await client.query("UPDATE board_members SET role = 'owner' WHERE board = $1 AND user_id = $2", [board, userId]);
        if (!canWrite(before)) await client.query("SELECT pg_notify($1, $2)", [REVOCATION_CHANNEL, JSON.stringify({ board, userId, changed: true })]);
        return { commit: true, result: before };
      });
    },
    async list(board) {
      const result = await pool.query<{ user_id: string; name: string; role: BoardRole; added_at: Date }>(
        "SELECT user_id, name, role, added_at FROM board_members WHERE board = $1 ORDER BY (role = 'owner') DESC, added_at, user_id",
        [board],
      );
      return result.rows.map((row) => ({ userId: row.user_id, name: row.name, role: row.role, addedAt: row.added_at }));
    },
    remove(board, userId) {
      return transact(pool, async (client) => {
        await lockKey(client, board);
        const removed = await client.query("DELETE FROM board_members WHERE board = $1 AND user_id = $2 AND role <> 'owner'", [board, userId]);
        if (removed.rowCount !== 1) return { commit: false, result: false };
        await client.query("DELETE FROM board_invites WHERE board = $1", [board]);
        // PostgreSQL sends the notice at the commit (ADR-0099).
        await client.query("SELECT pg_notify($1, $2)", [REVOCATION_CHANNEL, JSON.stringify({ board, userId })]);
        return { commit: true, result: true };
      });
    },
    deleteBoard(board, ownerId) {
      return transact<string[] | null>(pool, async (client) => {
        await lockKey(client, board);
        const owner = await client.query("SELECT 1 FROM board_members WHERE board = $1 AND user_id = $2 AND role = 'owner'", [board, ownerId]);
        if (owner.rowCount !== 1) return { commit: false, result: null };
        await client.query("INSERT INTO board_deletions (board, deleted_by) VALUES ($1, $2) ON CONFLICT DO NOTHING", [board, ownerId]);
        await client.query("DELETE FROM board_invites WHERE board = $1", [board]);
        await client.query("DELETE FROM board_links WHERE board = $1", [board]);
        await client.query("SELECT pg_notify($1, $2)", [REVOCATION_CHANNEL, JSON.stringify({ board, link: true })]);
        const former = await client.query<{ user_id: string }>("DELETE FROM board_members WHERE board = $1 RETURNING user_id", [board]);
        const userIds = former.rows.map((row) => row.user_id);
        for (const userId of userIds) await client.query("SELECT pg_notify($1, $2)", [REVOCATION_CHANNEL, JSON.stringify({ board, userId })]);
        return { commit: true, result: userIds };
      });
    },
    createInvite(board, codeHash, expiresAt, role = "member") {
      return transact(pool, async (client) => {
        await lockKey(client, board);
        await client.query("DELETE FROM board_invites WHERE board = $1 AND expires_at <= $2", [board, new Date()]);
        const open = await client.query<{ count: string }>("SELECT count(*) FROM board_invites WHERE board = $1", [board]);
        if (Number(open.rows[0]?.count) >= MAX_OPEN_INVITES) return { commit: false, result: false };
        await client.query("INSERT INTO board_invites (code_hash, board, expires_at, role) VALUES ($1, $2, $3, $4)", [codeHash, board, expiresAt, role]);
        return { commit: true, result: true };
      });
    },
    async cancelInvites(board) {
      await pool.query("DELETE FROM board_invites WHERE board = $1", [board]);
    },
    acceptInvite(board, codeHash, person) {
      return transact<BoardRole | "invite-invalid" | "board-full">(pool, async (client) => {
        await lockKey(client, board);
        const known = await client.query<{ role: BoardRole }>(roleSql, [board, person.userId]);
        if (known.rows[0]) return { commit: false, result: known.rows[0].role };
        const used = await client.query<{ role: GivenRole }>("DELETE FROM board_invites WHERE code_hash = $1 AND board = $2 AND expires_at > $3 RETURNING role", [
          codeHash,
          board,
          new Date(),
        ]);
        const given = used.rows[0]?.role;
        // The owner may have deleted the board while they also made an invite.
        const gone = await client.query("SELECT 1 FROM board_deletions WHERE board = $1", [board]);
        if (!given || gone.rowCount) return { commit: false, result: "invite-invalid" };
        const members = await client.query<{ count: string }>("SELECT count(*) FROM board_members WHERE board = $1", [board]);
        // The rollback keeps the invite open, so a full board doesn't spend it.
        if (Number(members.rows[0]?.count) >= MAX_MEMBERS) return { commit: false, result: "board-full" };
        await client.query("INSERT INTO board_members (board, user_id, name, role) VALUES ($1, $2, $3, $4)", [
          board,
          person.userId,
          memberName(person.name),
          given,
        ]);
        return { commit: true, result: given };
      });
    },
  };
}

interface LinkRow {
  id: string;
  board: string;
  role: GivenRole;
  password: string | null;
  epoch: number;
  expires_at: Date | null;
}

function postgresLinks(pool: pg.Pool): LinkStore {
  const columns = "id, board, role, password, epoch, expires_at";
  const linkOf = (row: LinkRow | undefined): BoardLink | null => (row ? { id: row.id, board: row.board, role: row.role, password: row.password, epoch: row.epoch, expiresAt: row.expires_at } : null);
  // PostgreSQL sends the notice with the commit of the one statement (ADR-0099).
  const notify = "pg_notify($2, json_build_object('board', board, 'link', true)::text)";
  return {
    get: async (board) => linkOf((await pool.query<LinkRow>(`SELECT ${columns} FROM board_links WHERE board = $1`, [board])).rows[0]),
    byId: async (id) => linkOf((await pool.query<LinkRow>(`SELECT ${columns} FROM board_links WHERE id = $1`, [id])).rows[0]),
    async save(board, { role, expiresAt, password }) {
      const { rows } = await pool.query<LinkRow>(
        `WITH saved AS (
           INSERT INTO board_links AS old (board, id, role, expires_at, password) VALUES ($1, $3, $4, $5, $6)
           ON CONFLICT (board) DO UPDATE SET role = $4, expires_at = $5,
             password = CASE WHEN $7 THEN $6 ELSE old.password END,
             epoch = old.epoch + CASE WHEN $7 THEN 1 ELSE 0 END
           RETURNING ${columns}
         ) SELECT ${columns}, ${notify} FROM saved`,
        [board, REVOCATION_CHANNEL, randomUUID(), role, expiresAt, password ?? null, password !== undefined],
      );
      return linkOf(rows[0]) as BoardLink;
    },
    async close(board) {
      const closed = await pool.query(`WITH gone AS (DELETE FROM board_links WHERE board = $1 RETURNING board) SELECT ${notify} FROM gone`, [board, REVOCATION_CHANNEL]);
      return closed.rowCount === 1;
    },
  };
}

function postgresPictures(pool: pg.Pool): PictureStore {
  const known = "SELECT 1 FROM board_pictures WHERE board = $1 AND id = $2";
  return {
    async add(board, id, { type, bytes }) {
      return transact(pool, async (client) => {
        // Parallel adds to one board count one at a time.
        await lockKey(client, `pictures:${board}`);
        if ((await client.query(known, [board, id])).rowCount) return { commit: false, result: true };
        const used = await client.query<{ sum: string | null }>("SELECT sum(length(bytes)) FROM board_pictures WHERE board = $1", [board]);
        if (Number(used.rows[0]?.sum ?? 0) + bytes.length > MAX_BOARD_PICTURE_BYTES) return { commit: false, result: false };
        await client.query("INSERT INTO board_pictures (board, id, type, bytes) VALUES ($1, $2, $3, $4)", [board, id, type, bytes]);
        return { commit: true, result: true };
      });
    },
    async get(board, id) {
      const result = await pool.query<{ type: string; bytes: Buffer }>("SELECT type, bytes FROM board_pictures WHERE board = $1 AND id = $2", [board, id]);
      return result.rows[0] ?? null;
    },
  };
}

interface VersionRow {
  id: string;
  name: string;
  author_id: string | null;
  author: string;
  created_at: Date;
}

const VERSION_COLUMNS = "id, name, author_id, author, created_at";
const versionOf = ({ id, name, author_id, author, created_at }: VersionRow): BoardVersion => ({ id, name, authorId: author_id, author, createdAt: created_at });

/** Deletes the automatic versions of a board that no rule keeps. */
async function trimVersions(client: Pick<pg.PoolClient, "query">, board: string): Promise<void> {
  const { rows } = await client.query<{ id: string; created_at: Date }>("SELECT id, created_at FROM board_versions WHERE board = $1 AND name = ''", [board]);
  const expired = expiredVersions(rows.map(({ id, created_at }) => ({ id, createdAt: created_at })));
  // Someone may name a version meanwhile, which keeps it.
  if (expired.length) await client.query("DELETE FROM board_versions WHERE id = ANY($1) AND name = ''", [expired]);
}

function postgresVersions(pool: pg.Pool): VersionStore {
  /** Runs `work` alone for the board, with room for one more name or not. */
  const underCap = <T>(board: string, work: (client: pg.PoolClient, isFull: boolean) => Promise<T>) =>
    transact(pool, async (client) => {
      await lockKey(client, `versions:${board}`);
      const named = await client.query<{ count: string }>("SELECT count(*) FROM board_versions WHERE board = $1 AND name <> ''", [board]);
      return { commit: true, result: await work(client, Number(named.rows[0]?.count) >= MAX_NAMED_VERSIONS) };
    });
  return {
    async list(board) {
      const { rows } = await pool.query<VersionRow>(`SELECT ${VERSION_COLUMNS} FROM board_versions WHERE board = $1 ORDER BY created_at DESC, id`, [board]);
      return rows.map(versionOf);
    },
    async state(board, id) {
      const { rows } = await pool.query<{ state: Buffer }>("SELECT state FROM board_versions WHERE board = $1 AND id = $2", [board, id]);
      return rows[0]?.state ?? null;
    },
    add: (board, state, name, author) =>
      underCap<BoardVersion | "full">(board, async (client, isFull) => {
        if (name && isFull) return "full";
        const { rows } = await client.query<VersionRow>(`INSERT INTO board_versions (board, name, author_id, author, state) VALUES ($1, $2, $3, $4, $5) RETURNING ${VERSION_COLUMNS}`, [
          board,
          name,
          author.userId,
          memberName(author.name),
          Buffer.from(state),
        ]);
        await trimVersions(client, board);
        return versionOf(rows[0] as VersionRow);
      }),
    rename: (board, id, name, author) =>
      underCap<"done" | "full" | "not-found">(board, async (client, isFull) => {
        const { rows } = await client.query<{ name: string }>("SELECT name FROM board_versions WHERE board = $1 AND id = $2", [board, id]);
        if (!rows[0]) return "not-found";
        if (!rows[0].name && isFull) return "full";
        await client.query("UPDATE board_versions SET name = $2, author_id = $3, author = $4 WHERE id = $1", [id, name, author.userId, memberName(author.name)]);
        return "done";
      }),
    async remove(board, id, authorId) {
      const result = await pool.query("DELETE FROM board_versions WHERE board = $1 AND id = $2 AND name <> '' AND ($3::text IS NULL OR author_id = $3)", [board, id, authorId ?? null]);
      return result.rowCount === 1;
    },
  };
}

interface NoticeRow {
  board: string;
  user_id: string;
  message: string;
  thread: string;
  kind: Notice["kind"];
  author: string;
  words: string;
  created_at: Date;
}

function postgresNotices(pool: pg.Pool): NoticeStore {
  return {
    async add(notices) {
      await transact(pool, async (client) => {
        for (const { board, userId, message, thread, kind, author, words, createdAt } of notices) {
          await client.query("INSERT INTO board_notices (board, user_id, message, thread, kind, author, words, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING", [board, userId, message, thread, kind, author, words, createdAt]);
        }
        const people = [...new Set(notices.map(({ userId }) => userId))].sort();
        for (const userId of people) {
          await client.query("DELETE FROM board_notices WHERE ctid IN (SELECT ctid FROM board_notices WHERE user_id = $1 ORDER BY created_at DESC, message OFFSET $2)", [userId, MAX_NOTICES]);
        }
        return { commit: true, result: undefined };
      });
    },
    async list(userId) {
      const { rows } = await pool.query<NoticeRow>("SELECT board, user_id, message, thread, kind, author, words, created_at FROM board_notices WHERE user_id = $1 ORDER BY created_at DESC, message", [userId]);
      return rows.map(({ user_id, created_at, ...notice }) => ({ ...notice, userId: user_id, createdAt: created_at }));
    },
    async clear(userId, board, thread) {
      await pool.query("DELETE FROM board_notices WHERE user_id = $1 AND ($2::text IS NULL OR board = $2) AND ($3::text IS NULL OR thread = $3)", [userId, board ?? null, thread ?? null]);
    },
    async drop(board, messages) {
      await pool.query("DELETE FROM board_notices WHERE board = $1 AND message = ANY($2)", [board, messages]);
    },
    async expire(before) {
      await pool.query("DELETE FROM board_notices WHERE created_at < $1", [before]);
    },
  };
}

interface WalkRow {
  id: string;
  title: string;
  author_id: string;
  author: string;
  length_ms: number;
  has_sound: boolean;
  created_at: Date;
}

function postgresWalks(pool: pg.Pool): WalkStore {
  return {
    async list(board) {
      const { rows } = await pool.query<WalkRow>("SELECT id, title, author_id, author, length_ms, sound IS NOT NULL AS has_sound, created_at FROM board_walks WHERE board = $1 ORDER BY created_at DESC, id", [board]);
      return rows.map(({ id, title, author_id, author, length_ms, has_sound, created_at }) => ({ id, title, authorId: author_id, author, ms: length_ms, hasSound: has_sound, createdAt: created_at }));
    },
    add: (board, { id, title, authorId, author, ms }, track) =>
      transact(pool, async (client) => {
        // Parallel adds to one board count one at a time.
        await lockKey(client, `walks:${board}`);
        const { rows } = await client.query<{ count: string }>("SELECT count(*) FROM board_walks WHERE board = $1", [board]);
        if (Number(rows[0]?.count) >= MAX_WALKS) return { commit: false, result: false };
        await client.query("INSERT INTO board_walks (id, board, title, author_id, author, length_ms, track) VALUES ($1, $2, $3, $4, $5, $6, $7)", [id, board, title, authorId, author, ms, JSON.stringify(track)]);
        return { commit: true, result: true };
      }),
    async track(board, id) {
      const { rows } = await pool.query<{ track: unknown }>("SELECT track FROM board_walks WHERE board = $1 AND id = $2", [board, id]);
      return rows[0]?.track ?? null;
    },
    async setSound(board, id, authorId, { type, bytes }) {
      const { rowCount } = await pool.query("UPDATE board_walks SET sound_type = $4, sound = $5 WHERE board = $1 AND id = $2 AND author_id = $3 AND sound IS NULL", [board, id, authorId, type, bytes]);
      return rowCount === 1;
    },
    async sound(board, id) {
      const { rows } = await pool.query<{ type: string; bytes: Buffer }>("SELECT sound_type AS type, sound AS bytes FROM board_walks WHERE board = $1 AND id = $2 AND sound IS NOT NULL", [board, id]);
      return rows[0] ?? null;
    },
    async remove(board, id, authorId) {
      const { rowCount } = await pool.query("DELETE FROM board_walks WHERE board = $1 AND id = $2 AND ($3::text IS NULL OR author_id = $3)", [board, id, authorId ?? null]);
      return rowCount === 1;
    },
  };
}

function postgresTemplates(pool: pg.Pool): TemplateStore {
  return {
    async list(userId) {
      const { rows } = await pool.query<{ id: string; name: string; created_at: Date }>("SELECT id, name, created_at FROM personal_templates WHERE user_id = $1 ORDER BY lower(name), created_at", [userId]);
      return rows.map(({ id, name, created_at }) => ({ id, name, createdAt: created_at }));
    },
    add: (userId, id, name, file) =>
      transact(pool, async (client) => {
        await lockKey(client, `templates:${userId}`);
        const { rows } = await client.query<{ count: string }>("SELECT count(*) FROM personal_templates WHERE user_id = $1", [userId]);
        if (Number(rows[0]?.count) >= MAX_TEMPLATES) return { commit: false, result: false };
        await client.query("INSERT INTO personal_templates (id, user_id, name, file) VALUES ($1, $2, $3, $4)", [id, userId, name, file]);
        return { commit: true, result: true };
      }),
    async file(userId, id) {
      const { rows } = await pool.query<{ file: string }>("SELECT file FROM personal_templates WHERE user_id = $1 AND id = $2", [userId, id]);
      return rows[0]?.file;
    },
    async remove(userId, id) {
      const { rowCount } = await pool.query("DELETE FROM personal_templates WHERE user_id = $1 AND id = $2", [userId, id]);
      return rowCount === 1;
    },
  };
}

async function migrate(pool: pg.Pool, logger: Logger): Promise<void> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((file) => MIGRATION_FILE.test(file)).sort();
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const done = new Set((await client.query<{ id: string }>("SELECT id FROM schema_migrations")).rows.map((row) => row.id));
    for (const file of files) {
      const id = file.slice(0, 4);
      if (done.has(id)) continue;
      const sql = await readFile(`${MIGRATIONS_DIR}${file}`, "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [id]);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
      logger.info({ migration: id }, "migrated");
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]).catch(() => undefined);
    client.release();
  }
}

/** Pool limits. A stalled database fails calls within seconds instead of queueing them (ADR-0083). */
export const POOL_SETTINGS = { max: 5, connectionTimeoutMillis: 5000, query_timeout: 10_000, statement_timeout: 10_000 } as const;

// Keeps the 3 newest archived states of a board, and the last state of each of its 7 latest reset days in UTC.
// A member can force resets, so newest-only would let them push out every good state (ADR-0095).
const TRIM_ARCHIVE_SQL = `DELETE FROM board_history_archive WHERE name = $1 AND id NOT IN (
    SELECT id FROM (
      SELECT id,
        row_number() OVER (ORDER BY archived_at DESC, id DESC) AS place,
        row_number() OVER (PARTITION BY day ORDER BY archived_at DESC, id DESC) AS place_in_day,
        dense_rank() OVER (ORDER BY day DESC) AS day_place
      FROM (SELECT id, archived_at, (archived_at AT TIME ZONE 'UTC')::date AS day FROM board_history_archive WHERE name = $1) AS dated
    ) AS ranked
    WHERE place <= 3 OR (place_in_day = 1 AND day_place <= 7)
  )`;

/** Connects, applies pending migrations, and returns the store. Rejects if PostgreSQL is unreachable. */
export async function openBoardStore(connectionString: string, logger: Logger): Promise<BoardStore> {
  const pool = new pg.Pool({ connectionString, ...POOL_SETTINGS });
  pool.on("error", (err) => logger.error({ err }, "database pool error"));
  try {
    await migrate(pool, logger);
  } catch (err) {
    await pool.end();
    throw err;
  }
  const storeSql = `INSERT INTO board_documents (name, state, updated_at, title) VALUES ($1, $2, now(), COALESCE($3::text, ''))
         ON CONFLICT (name) DO UPDATE SET state = EXCLUDED.state, updated_at = now(), title = COALESCE($3::text, board_documents.title)`;
  // One statement sees the row as it was before, so the version holds what this store replaces (ADR-0133).
  const storeAndKeepSql = `WITH kept AS (
      INSERT INTO board_versions (board, state, created_at)
      SELECT name, state, updated_at FROM board_documents AS d
      WHERE name = $1 AND NOT EXISTS (
        SELECT 1 FROM board_versions WHERE board = $1 AND name = '' AND created_at > d.updated_at - $4 * interval '1 millisecond'
      ) RETURNING id
    ) ${storeSql} RETURNING (SELECT count(*) FROM kept) AS kept`;
  return {
    async fetch(name) {
      const result = await pool.query<{ state: Buffer }>("SELECT state FROM board_documents WHERE name = $1", [name]);
      const row = result.rows[0];
      return row ? new Uint8Array(row.state) : null;
    },
    async store(name, state, title) {
      const { rows } = await pool.query<{ kept: string }>(storeAndKeepSql, [name, Buffer.from(state), title ?? null, VERSION_EVERY_MS]);
      // The board is safe by now. Versions that stay too long go with the next one.
      if (rows[0]?.kept === "1") await trimVersions(pool, name).catch((err: unknown) => logger.warn({ err, documentName: name }, "old versions stay"));
    },
    async summaries(names) {
      const result = await pool.query<{ name: string; title: string; updated_at: Date }>("SELECT name, title, updated_at FROM board_documents WHERE name = ANY($1)", [names]);
      return new Map(result.rows.map((row) => [row.name, { title: row.title, updatedAt: row.updated_at }]));
    },
    async reset(name, oldState, newState) {
      // The archive and the new state commit together, or neither does.
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("INSERT INTO board_history_archive (name, state) VALUES ($1, $2)", [name, Buffer.from(oldState)]);
        await client.query(TRIM_ARCHIVE_SQL, [name]);
        await client.query(storeSql, [name, Buffer.from(newState), null]);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async purge(before) {
      const names = await transact(pool, async (client) => {
        const due = await client.query<{ board: string }>("UPDATE board_deletions SET purged_at = now() WHERE purged_at IS NULL AND deleted_at < $1 RETURNING board", [before]);
        const boards = due.rows.map((row) => row.board);
        await client.query("DELETE FROM board_documents WHERE name = ANY($1)", [boards]);
        await client.query("DELETE FROM board_history_archive WHERE name = ANY($1)", [boards]);
        await client.query("DELETE FROM board_pictures WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_versions WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_notices WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_walks WHERE board = ANY($1)", [boards]);
        return { commit: true, result: boards };
      });
      return names.length;
    },
    agentTokens: postgresTokenStore(pool),
    members: postgresMembership(pool),
    pictures: postgresPictures(pool),
    versions: postgresVersions(pool),
    notices: postgresNotices(pool),
    templates: postgresTemplates(pool),
    links: postgresLinks(pool),
    walks: postgresWalks(pool),
    listen(handlers) {
      // A connection of its own. The pool hands its connections to other work.
      const { connectionTimeoutMillis, query_timeout } = POOL_SETTINGS;
      const createClient = () => new pg.Client({ connectionString, connectionTimeoutMillis, query_timeout, keepAlive: true });
      return listenForRevocations({ createClient, handlers, logger });
    },
    async close() {
      await pool.end();
    },
  };
}
