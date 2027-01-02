import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import type { Logger } from "pino";
import type { Digest, Sketch } from "board-model";
import type { AgentAccess, AgentTokenRecord } from "./agent-tokens.ts";
import type { BoardLink, LinkStore } from "./links.ts";
import { canWrite, MAX_MEMBERS, MAX_OPEN_INVITES, MAX_OWNED_BOARDS, memberName, type BoardMember, type BoardRole, type GivenRole, type MembershipStore } from "./membership.ts";
import { MAX_BOARD_MEDIA_BYTES, partSize, partsOf, type MediaStore } from "./media.ts";
import { MAX_BOARD_PICTURE_BYTES, type PictureStore } from "./pictures.ts";
import { listenForRevocations, REVOCATION_CHANNEL, type RevocationHandlers } from "./revocations.ts";
import { MAX_OWNED_SPACES, MAX_SPACE_BOARDS, MAX_SPACE_MEMBERS, templateKey, type SpaceStore, type StarStore } from "./spaces.ts";
import { MAX_LISTED_TOKENS, type AgentTokenStore } from "./token-store.ts";
import { MAX_TEMPLATES, type TemplateStore } from "./templates.ts";
import { MAX_ACTIVITY, type ActivityStore, type Stretch } from "./activity.ts";
import { lastDaily, newStopCode, type MailChoice, type MailStore } from "./mail-people.ts";
import { MAX_NOTICES, type FollowerStore, type Notice, type NoticeStore } from "./notices.ts";
import { expiredVersions, MAX_NAMED_VERSIONS, VERSION_EVERY_MS, type BoardVersion, type VersionStore } from "./versions.ts";
import { MAX_WALKS, type WalkStore } from "./walks.ts";

const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));
const MIGRATION_FILE = /^(\d{4})-[a-z0-9-]+\.sql$/;
// Any fixed key works. It must stay the same across releases.
const MIGRATION_LOCK_KEY = 7_340_021;

export interface BoardSummary {
  title: string;
  updatedAt: Date;
  /** Missing until the board gets its first store since ADR-0147. */
  sketch?: Sketch;
}

/** A board that holds the words of a search. */
export interface BoardWords {
  name: string;
  title: string;
  words: string;
  /** The id of the object of each line of `words`. */
  items: string;
}

/** The PostgreSQL store for board state, board members, pictures, and agent token records. `sync-server` owns every table. */
export interface BoardStore {
  fetch(name: string): Promise<Uint8Array | null>;
  /** `title` is the title inside the state, for a list that opens no board (ADR-0121). */
  store(name: string, state: Uint8Array, title?: string, digest?: Digest): Promise<void>;
  /** The title and the last change of each stored board. Optional for stores that predate titles. */
  summaries?(names: readonly string[]): Promise<Map<string, BoardSummary>>;
  /** The boards of the list whose title and objects hold every word, the last changed first (ADR-0147). `words` are in lower case. */
  search?(names: readonly string[], words: readonly string[], limit: number): Promise<BoardWords[]>;
  /** The name of a stored board without a digest, or null. */
  undigested?(): Promise<string | null>;
  /** Gives a board without a digest its first one. */
  setDigest?(name: string, digest: Digest): Promise<void>;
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
  mail?: MailStore;
  followers?: FollowerStore;
  activity?: ActivityStore;
  /** The templates that people keep (ADR-0139). Optional for stores that predate them. */
  templates?: TemplateStore;
  /** The open link of each board (ADR-0143). Optional for stores that predate them. */
  links?: LinkStore;
  /** Recorded walks through each board (ADR-0146). Optional for stores that predate them. */
  walks?: WalkStore;
  /** The video and sound files of each board (ADR-0153). Optional for stores that predate them. */
  media?: MediaStore;
  /** Groups with shared boards (ADR-0147). Optional for stores that predate them. */
  spaces?: SpaceStore;
  stars?: StarStore;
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
  // The view adds the people of the space of a board (ADR-0147).
  const role = async (board: string, userId: string): Promise<BoardRole | null> => {
    const result = await pool.query<{ role: BoardRole }>("SELECT role FROM board_access WHERE board = $1 AND user_id = $2", [board, userId]);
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
      const result = await pool.query<{ board: string; role: BoardRole }>("SELECT board, role FROM board_access WHERE user_id = $1 AND board = ANY($2)", [
        userId,
        boards,
      ]);
      return new Map(result.rows.map((row) => [row.board, row.role]));
    },
    async boardsOf(userId) {
      const result = await pool.query<{ board: string; role: BoardRole; space: string | null }>("SELECT board, role, space FROM board_access WHERE user_id = $1 ORDER BY added_at DESC, board", [userId]);
      return result.rows.map(({ board, role: own, space }) => ({ board, role: own, ...(space === null ? {} : { space }) }));
    },
    async ownersOf(boards) {
      const { rows } = await pool.query<{ board: string; name: string }>("SELECT board, name FROM board_members WHERE role = 'owner' AND board = ANY($1)", [boards]);
      return new Map(rows.map(({ board, name }) => [board, name]));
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
      const { rows } = await pool.query<PersonRow>("SELECT user_id, name, role, added_at, space FROM board_access WHERE board = $1 ORDER BY (role = 'owner') DESC, added_at, user_id", [board]);
      return rows.map(personOf);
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
        const former = await client.query<{ user_id: string }>("SELECT user_id FROM board_access WHERE board = $1", [board]);
        // The record keeps the people and the space, so the board can come back whole (ADR-0147).
        await client.query(
          `INSERT INTO board_deletions (board, deleted_by, people, space)
           SELECT $1, $2, (SELECT jsonb_agg(m) FROM board_members m WHERE board = $1), (SELECT space FROM space_boards WHERE board = $1) ON CONFLICT DO NOTHING`,
          [board, ownerId],
        );
        await client.query("DELETE FROM space_boards WHERE board = $1", [board]);
        await client.query("DELETE FROM board_invites WHERE board = $1", [board]);
        await client.query("DELETE FROM board_links WHERE board = $1", [board]);
        await client.query("SELECT pg_notify($1, $2)", [REVOCATION_CHANNEL, JSON.stringify({ board, link: true })]);
        await client.query("DELETE FROM board_members WHERE board = $1", [board]);
        const userIds = former.rows.map((row) => row.user_id);
        for (const userId of userIds) await client.query("SELECT pg_notify($1, $2)", [REVOCATION_CHANNEL, JSON.stringify({ board, userId })]);
        return { commit: true, result: userIds };
      });
    },
    async deletedBy(userId) {
      const { rows } = await pool.query<{ board: string; deleted_at: Date }>("SELECT board, deleted_at FROM board_deletions WHERE deleted_by = $1 AND purged_at IS NULL ORDER BY deleted_at DESC, board", [userId]);
      return rows.map(({ board, deleted_at }) => ({ board, deletedAt: deleted_at }));
    },
    restore(board, ownerId) {
      return transact<boolean | "too-many-boards">(pool, async (client) => {
        await lockKey(client, ownerId);
        await lockKey(client, board);
        const gone = await client.query<{ people: PersonRow[] | null; space: string | null }>("DELETE FROM board_deletions WHERE board = $1 AND deleted_by = $2 AND purged_at IS NULL RETURNING people, space", [board, ownerId]);
        const record = gone.rows[0];
        if (!record) return { commit: false, result: false };
        const owned = await client.query<{ count: string }>("SELECT count(*) FROM board_members WHERE user_id = $1 AND role = 'owner'", [ownerId]);
        if (Number(owned.rows[0]?.count) >= MAX_OWNED_BOARDS) return { commit: false, result: "too-many-boards" };
        // A record from before ADR-0147 names nobody but the owner.
        const people = record.people ?? [{ user_id: ownerId, name: "", role: "owner", added_at: new Date() }];
        for (const { user_id, name, role: own, added_at } of people) {
          await client.query("INSERT INTO board_members (board, user_id, name, role, added_at) VALUES ($1, $2, $3, $4, $5)", [board, user_id, name, own, added_at]);
        }
        if (record.space) {
          await client.query(
            `INSERT INTO space_boards (board, space) SELECT $1, id FROM spaces
             WHERE id = $2 AND (SELECT count(*) FROM space_boards WHERE space = $2) < $3`,
            [board, record.space, MAX_SPACE_BOARDS],
          );
        }
        return { commit: true, result: true };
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
        const known = await client.query<{ role: BoardRole }>("SELECT role FROM board_members WHERE board = $1 AND user_id = $2", [board, person.userId]);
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

type SpaceRow = { id: string; name: string; role: BoardRole };
interface PersonRow {
  user_id: string;
  name: string;
  role: BoardRole;
  added_at: Date;
  space?: string | null;
}
const personOf = ({ user_id, name, role, added_at, space }: PersonRow): BoardMember => ({ userId: user_id, name, role, addedAt: added_at, ...(space ? { space } : {}) });

/** Every server checks its open connections again, since a space can change many boards at once (ADR-0147). */
const noticeSpaces = (client: Pick<pg.PoolClient, "query">) => client.query("SELECT pg_notify($1, $2)", [REVOCATION_CHANNEL, JSON.stringify({ spaces: true })]);

function postgresSpaces(pool: pg.Pool): SpaceStore {
  const countOf = async (client: pg.PoolClient, sql: string, key: string) => Number((await client.query<{ count: string }>(sql, [key])).rows[0]?.count);
  const owned = (client: pg.PoolClient, userId: string) => countOf(client, "SELECT count(*) FROM space_members WHERE user_id = $1 AND role = 'owner'", userId);
  return {
    create: (id, name, person) =>
      transact(pool, async (client) => {
        await lockKey(client, `spaces:${person.userId}`);
        if ((await owned(client, person.userId)) >= MAX_OWNED_SPACES) return { commit: false, result: false };
        await client.query("INSERT INTO spaces (id, name) VALUES ($1, $2)", [id, name]);
        await client.query("INSERT INTO space_members (space, user_id, name, role) VALUES ($1, $2, $3, 'owner')", [id, person.userId, memberName(person.name)]);
        return { commit: true, result: true };
      }),
    async list(userId) {
      return (await pool.query<SpaceRow>("SELECT id, s.name, role FROM spaces s JOIN space_members m ON m.space = s.id WHERE user_id = $1 ORDER BY lower(s.name), id", [userId])).rows;
    },
    async get(id, userId) {
      return (await pool.query<SpaceRow>("SELECT id, s.name, role FROM spaces s JOIN space_members m ON m.space = s.id WHERE id = $1 AND user_id = $2", [id, userId])).rows[0] ?? null;
    },
    async rename(id, name) {
      await pool.query("UPDATE spaces SET name = $2 WHERE id = $1", [id, name]);
    },
    remove: (id) =>
      transact(pool, async (client) => {
        await client.query("DELETE FROM personal_templates WHERE user_id = $1", [templateKey(id)]);
        await client.query("DELETE FROM spaces WHERE id = $1", [id]);
        await noticeSpaces(client);
        return { commit: true, result: undefined };
      }),
    async people(id) {
      return (await pool.query<PersonRow>("SELECT user_id, name, role, added_at FROM space_members WHERE space = $1 ORDER BY (role = 'owner') DESC, added_at, user_id", [id])).rows.map(personOf);
    },
    setRole: (id, userId, role) =>
      transact(pool, async (client) => {
        const { rowCount } = await client.query("UPDATE space_members SET role = $3 WHERE space = $1 AND user_id = $2 AND role <> 'owner'", [id, userId, role]);
        await noticeSpaces(client);
        return { commit: rowCount === 1, result: rowCount === 1 };
      }),
    transfer: (id, ownerId, userId) =>
      transact<"done" | "not-found" | "too-many-spaces">(pool, async (client) => {
        await lockKey(client, `spaces:${userId}`);
        if ((await owned(client, userId)) >= MAX_OWNED_SPACES) return { commit: false, result: "too-many-spaces" };
        // The unique owner index allows one owner at each moment, so the old one steps back first.
        const before = await client.query("UPDATE space_members SET role = 'member' WHERE space = $1 AND user_id = $2 AND role = 'owner'", [id, ownerId]);
        const after = await client.query("UPDATE space_members SET role = 'owner' WHERE space = $1 AND user_id = $2 AND user_id <> $3", [id, userId, ownerId]);
        if (before.rowCount !== 1 || after.rowCount !== 1) return { commit: false, result: "not-found" };
        await noticeSpaces(client);
        return { commit: true, result: "done" };
      }),
    leave: (id, userId) =>
      transact(pool, async (client) => {
        await lockKey(client, `space:${id}`);
        const { rowCount } = await client.query("DELETE FROM space_members WHERE space = $1 AND user_id = $2 AND role <> 'owner'", [id, userId]);
        await client.query("DELETE FROM space_invites WHERE space = $1", [id]);
        await noticeSpaces(client);
        return { commit: rowCount === 1, result: rowCount === 1 };
      }),
    invite: (id, codeHash, role, expiresAt) =>
      transact(pool, async (client) => {
        await lockKey(client, `space:${id}`);
        await client.query("DELETE FROM space_invites WHERE space = $1 AND expires_at <= $2", [id, new Date()]);
        if ((await countOf(client, "SELECT count(*) FROM space_invites WHERE space = $1", id)) >= MAX_OPEN_INVITES) return { commit: false, result: false };
        await client.query("INSERT INTO space_invites (code_hash, space, role, expires_at) VALUES ($1, $2, $3, $4)", [codeHash, id, role, expiresAt]);
        return { commit: true, result: true };
      }),
    async cancelInvites(id) {
      await pool.query("DELETE FROM space_invites WHERE space = $1", [id]);
    },
    join: (id, codeHash, person) =>
      transact<BoardRole | "invite-invalid" | "space-full">(pool, async (client) => {
        await lockKey(client, `space:${id}`);
        const known = (await client.query<{ role: BoardRole }>("SELECT role FROM space_members WHERE space = $1 AND user_id = $2", [id, person.userId])).rows[0];
        if (known) return { commit: false, result: known.role };
        const used = await client.query<{ role: GivenRole }>("DELETE FROM space_invites WHERE code_hash = $1 AND space = $2 AND expires_at > $3 RETURNING role", [codeHash, id, new Date()]);
        const given = used.rows[0]?.role;
        if (!given) return { commit: false, result: "invite-invalid" };
        // The rollback keeps the invite open, so a full space doesn't spend it.
        if ((await countOf(client, "SELECT count(*) FROM space_members WHERE space = $1", id)) >= MAX_SPACE_MEMBERS) return { commit: false, result: "space-full" };
        await client.query("INSERT INTO space_members (space, user_id, name, role) VALUES ($1, $2, $3, $4)", [id, person.userId, memberName(person.name), given]);
        await noticeSpaces(client);
        return { commit: true, result: given };
      }),
    async boardsFor(userId) {
      const { rows } = await pool.query<{ board: string; space: string }>("SELECT board, b.space FROM space_boards b JOIN space_members m ON m.space = b.space WHERE user_id = $1", [userId]);
      return new Map(rows.map(({ board, space }) => [board, space]));
    },
    addBoard: (id, board) =>
      transact(pool, async (client) => {
        await lockKey(client, `space:${id}`);
        const { rows } = await client.query<{ count: string }>("SELECT count(*) FROM space_boards WHERE space = $1 AND board <> $2", [id, board]);
        // The space or the board may have gone while the route checked both.
        const whole = await client.query("SELECT 1 FROM spaces WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM board_deletions WHERE board = $2)", [id, board]);
        if (Number(rows[0]?.count) >= MAX_SPACE_BOARDS || whole.rowCount !== 1) return { commit: false, result: false };
        await client.query("INSERT INTO space_boards (board, space) VALUES ($1, $2) ON CONFLICT (board) DO UPDATE SET space = $2, added_at = now()", [board, id]);
        await noticeSpaces(client);
        return { commit: true, result: true };
      }),
    dropBoard: (id, board) =>
      transact(pool, async (client) => {
        const { rowCount } = await client.query("DELETE FROM space_boards WHERE space = $1 AND board = $2", [id, board]);
        await noticeSpaces(client);
        return { commit: rowCount === 1, result: rowCount === 1 };
      }),
  };
}

function postgresStars(pool: pg.Pool): StarStore {
  return {
    async of(userId) {
      return new Set((await pool.query<{ board: string }>("SELECT board FROM board_stars WHERE user_id = $1", [userId])).rows.map(({ board }) => board));
    },
    async set(userId, board, on) {
      await pool.query(on ? "INSERT INTO board_stars (user_id, board) VALUES ($1, $2) ON CONFLICT DO NOTHING" : "DELETE FROM board_stars WHERE user_id = $1 AND board = $2", [userId, board]);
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

const noticeOf = ({ user_id, created_at, ...notice }: NoticeRow): Notice => ({ ...notice, userId: user_id, createdAt: created_at });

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
      return rows.map(noticeOf);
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

function postgresMail(pool: pg.Pool): MailStore {
  return {
    async seen(userId, address) {
      await pool.query(
        `INSERT INTO mail_people (user_id, address, stop_code) VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE SET address = excluded.address, seen_at = now()
         WHERE mail_people.address IS DISTINCT FROM excluded.address OR mail_people.seen_at < now() - interval '1 day'`,
        [userId, address ?? null, newStopCode()],
      );
    },
    async read(userId) {
      const { rows } = await pool.query<{ choice: MailChoice; address: string | null }>("SELECT choice, address FROM mail_people WHERE user_id = $1", [userId]);
      const [row] = rows;
      return { choice: row?.choice ?? "soon", ...(row?.address ? { address: row.address } : {}) };
    },
    async choose(userId, choice) {
      await transact(pool, async (client) => {
        const before = await client.query<{ choice: MailChoice }>("SELECT choice FROM mail_people WHERE user_id = $1 FOR UPDATE", [userId]);
        await client.query("INSERT INTO mail_people (user_id, choice, stop_code) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET choice = excluded.choice", [userId, choice, newStopCode()]);
        // The mails begin with what comes next.
        if (before.rows[0]?.choice === "never") await client.query("UPDATE board_notices SET mailed_at = now() WHERE user_id = $1 AND mailed_at IS NULL", [userId]);
        return { commit: true, result: undefined };
      });
    },
    async stop(code) {
      const { rowCount } = await pool.query("UPDATE mail_people SET choice = 'never' WHERE stop_code = $1", [code]);
      return rowCount === 1;
    },
    claim: (now, before, except) =>
      transact(pool, async (client) => {
        const due = await client.query<{ user_id: string; address: string; stop_code: string }>(
          `SELECT user_id, address, stop_code FROM mail_people p
           WHERE address IS NOT NULL AND user_id <> ALL($3) AND (choice = 'soon' OR (choice = 'daily' AND (mailed_at IS NULL OR mailed_at <= $2)))
             AND EXISTS (SELECT 1 FROM board_notices n WHERE n.user_id = p.user_id AND n.mailed_at IS NULL AND n.created_at <= $1)
           ORDER BY user_id LIMIT 1 FOR UPDATE SKIP LOCKED`,
          [before, lastDaily(now), except],
        );
        const [person] = due.rows;
        if (!person) return { commit: false, result: undefined };
        const taken = await client.query<NoticeRow>(
          "UPDATE board_notices SET mailed_at = $2 WHERE user_id = $1 AND mailed_at IS NULL RETURNING board, user_id, message, thread, kind, author, words, created_at",
          [person.user_id, now],
        );
        await client.query("UPDATE mail_people SET mailed_at = $2 WHERE user_id = $1", [person.user_id, now]);
        const notices = taken.rows.map(noticeOf).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return { commit: true, result: { userId: person.user_id, address: person.address, stopCode: person.stop_code, notices, at: now } };
      }),
    async release({ userId, at }) {
      await pool.query("UPDATE board_notices SET mailed_at = NULL WHERE user_id = $1 AND mailed_at = $2", [userId, at]);
      await pool.query("UPDATE mail_people SET mailed_at = NULL WHERE user_id = $1", [userId]);
    },
    async forget(before) {
      await pool.query("UPDATE mail_people SET address = NULL WHERE seen_at < $1 AND address IS NOT NULL", [before]);
    },
  };
}

function postgresFollowers(pool: pg.Pool): FollowerStore {
  return {
    async of(board) {
      const { rows } = await pool.query<{ user_id: string }>("SELECT user_id FROM board_followers WHERE board = $1", [board]);
      return rows.map(({ user_id }) => user_id);
    },
    async has(board, userId) {
      const { rows } = await pool.query("SELECT 1 FROM board_followers WHERE board = $1 AND user_id = $2", [board, userId]);
      return rows.length > 0;
    },
    async set(board, userId, on) {
      const sql = on ? "INSERT INTO board_followers (board, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING" : "DELETE FROM board_followers WHERE board = $1 AND user_id = $2";
      await pool.query(sql, [board, userId]);
    },
  };
}

interface StretchRow extends Omit<Stretch, "userId" | "startedAt" | "endedAt"> {
  user_id: string;
  started_at: Date;
  ended_at: Date;
}

function postgresActivity(pool: pg.Pool): ActivityStore {
  return {
    async keep(stretches) {
      for (const { id, board, userId, name, added, changed, deleted, items, startedAt, endedAt } of stretches) {
        await pool.query(
          `INSERT INTO board_activity (id, board, user_id, name, added, changed, deleted, items, started_at, ended_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO UPDATE SET added = excluded.added, changed = excluded.changed, deleted = excluded.deleted, items = excluded.items, ended_at = excluded.ended_at`,
          [id, board, userId, name, added, changed, deleted, items, startedAt, endedAt],
        );
      }
    },
    async list(board) {
      const { rows } = await pool.query<StretchRow>("SELECT id, board, user_id, name, added, changed, deleted, items, started_at, ended_at FROM board_activity WHERE board = $1 AND added + changed + deleted > 0 ORDER BY ended_at DESC LIMIT $2", [board, MAX_ACTIVITY]);
      return rows.map(({ user_id, started_at, ended_at, ...row }) => ({ ...row, userId: user_id, startedAt: started_at, endedAt: ended_at }));
    },
    async expire(before) {
      await pool.query("DELETE FROM board_activity WHERE ended_at < $1", [before]);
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

function postgresMedia(pool: pg.Pool): MediaStore {
  return {
    begin: (board, id, size, authorId) =>
      transact<"begun" | "full" | "taken">(pool, async (client) => {
        // Parallel adds to one board count one at a time.
        await lockKey(client, `media:${board}`);
        const { rows } = await client.query<{ sum: string | null; taken: boolean | null }>("SELECT sum(size) AS sum, bool_or(id = $2) AS taken FROM board_media WHERE board = $1", [board, id]);
        if (rows[0]?.taken) return { commit: false, result: "taken" };
        if (Number(rows[0]?.sum ?? 0) + size > MAX_BOARD_MEDIA_BYTES) return { commit: false, result: "full" };
        await client.query("INSERT INTO board_media (board, id, size, author_id) VALUES ($1, $2, $3, $4)", [board, id, size, authorId]);
        return { commit: true, result: "begun" };
      }),
    addPart: (board, id, part, authorId, bytes, type) =>
      transact<"more" | "done" | "wrong" | "not-found">(pool, async (client) => {
        // The lock on the row lets the last of parallel parts see all the others.
        const { rows } = await client.query<{ size: number }>("SELECT size FROM board_media WHERE board = $1 AND id = $2 AND author_id = $3 FOR UPDATE", [board, id, authorId]);
        if (!rows[0]) return { commit: false, result: "not-found" };
        const { size } = rows[0];
        if (bytes.length === 0 || bytes.length !== partSize(size, part)) return { commit: false, result: "wrong" };
        const added = await client.query("INSERT INTO board_media_parts (board, id, part, bytes) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", [board, id, part, bytes]);
        if (!added.rowCount) return { commit: false, result: "wrong" };
        const count = await client.query<{ count: string }>("SELECT count(*) FROM board_media_parts WHERE board = $1 AND id = $2", [board, id]);
        const done = Number(count.rows[0]?.count) === partsOf(size);
        await client.query("UPDATE board_media SET type = COALESCE($3, type), done = $4 WHERE board = $1 AND id = $2", [board, id, type ?? null, done]);
        return { commit: true, result: done ? "done" : "more" };
      }),
    async facts(board, id) {
      const { rows } = await pool.query<{ size: number; type: string }>("SELECT size, type FROM board_media WHERE board = $1 AND id = $2 AND done", [board, id]);
      return rows[0] ?? null;
    },
    async part(board, id, part) {
      const { rows } = await pool.query<{ bytes: Buffer }>("SELECT bytes FROM board_media_parts p JOIN board_media m USING (board, id) WHERE board = $1 AND id = $2 AND part = $3 AND done", [board, id, part]);
      return rows[0]?.bytes ?? null;
    },
    async cancel(board, id, authorId) {
      return (await pool.query("DELETE FROM board_media WHERE board = $1 AND id = $2 AND author_id = $3 AND NOT done", [board, id, authorId])).rowCount === 1;
    },
    async sweep(before) {
      return (await pool.query("DELETE FROM board_media WHERE NOT done AND created_at < $1", [before])).rowCount ?? 0;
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
  const storeSql = `INSERT INTO board_documents (name, state, updated_at, title, sketch, words, word_items) VALUES ($1, $2, now(), COALESCE($3::text, ''), $4::jsonb, $5::text, $6::text)
         ON CONFLICT (name) DO UPDATE SET state = EXCLUDED.state, updated_at = now(), title = COALESCE($3::text, board_documents.title),
           sketch = COALESCE($4::jsonb, board_documents.sketch), words = COALESCE($5::text, board_documents.words), word_items = COALESCE($6::text, board_documents.word_items)`;
  // One statement sees the row as it was before, so the version holds what this store replaces (ADR-0133).
  const storeAndKeepSql = `WITH kept AS (
      INSERT INTO board_versions (board, state, created_at)
      SELECT name, state, updated_at FROM board_documents AS d
      WHERE name = $1 AND NOT EXISTS (
        SELECT 1 FROM board_versions WHERE board = $1 AND name = '' AND created_at > d.updated_at - $7 * interval '1 millisecond'
      ) RETURNING id
    ) ${storeSql} RETURNING (SELECT count(*) FROM kept) AS kept`;
  return {
    async fetch(name) {
      const result = await pool.query<{ state: Buffer }>("SELECT state FROM board_documents WHERE name = $1", [name]);
      const row = result.rows[0];
      return row ? new Uint8Array(row.state) : null;
    },
    async store(name, state, title, digest) {
      const { rows } = await pool.query<{ kept: string }>(storeAndKeepSql, [name, Buffer.from(state), title ?? null, digest ? JSON.stringify(digest.sketch) : null, digest?.words ?? null, digest?.items ?? null, VERSION_EVERY_MS]);
      // The board is safe by now. Versions that stay too long go with the next one.
      if (rows[0]?.kept === "1") await trimVersions(pool, name).catch((err: unknown) => logger.warn({ err, documentName: name }, "old versions stay"));
    },
    async summaries(names) {
      const result = await pool.query<{ name: string; title: string; updated_at: Date; sketch: Sketch | null }>("SELECT name, title, updated_at, sketch FROM board_documents WHERE name = ANY($1)", [names]);
      return new Map(result.rows.map((row) => [row.name, { title: row.title, updatedAt: row.updated_at, ...(row.sketch ? { sketch: row.sketch } : {}) }]));
    },
    async search(names, words, limit) {
      // `position` takes each word as it is, so no sign of a person acts as a pattern.
      const { rows } = await pool.query<BoardWords>(
        `SELECT name, title, COALESCE(words, '') AS words, COALESCE(word_items, '') AS items FROM board_documents
         WHERE name = ANY($1) AND (SELECT bool_and(position(word IN lower(title || ' ' || COALESCE(words, ''))) > 0) FROM unnest($2::text[]) AS word)
         ORDER BY updated_at DESC LIMIT $3`,
        [names, words, limit],
      );
      return rows;
    },
    async undigested() {
      return (await pool.query<{ name: string }>("SELECT name FROM board_documents WHERE words IS NULL LIMIT 1")).rows[0]?.name ?? null;
    },
    async setDigest(name, digest) {
      await pool.query("UPDATE board_documents SET sketch = $2, words = $3, word_items = $4 WHERE name = $1 AND words IS NULL", [name, JSON.stringify(digest.sketch), digest.words, digest.items]);
    },
    async reset(name, oldState, newState) {
      // The archive and the new state commit together, or neither does.
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("INSERT INTO board_history_archive (name, state) VALUES ($1, $2)", [name, Buffer.from(oldState)]);
        await client.query(TRIM_ARCHIVE_SQL, [name]);
        await client.query(storeSql, [name, Buffer.from(newState), null, null, null, null]);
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
        const due = await client.query<{ board: string }>("UPDATE board_deletions SET purged_at = now(), people = NULL, space = NULL WHERE purged_at IS NULL AND deleted_at < $1 RETURNING board", [before]);
        const boards = due.rows.map((row) => row.board);
        await client.query("DELETE FROM board_documents WHERE name = ANY($1)", [boards]);
        await client.query("DELETE FROM board_history_archive WHERE name = ANY($1)", [boards]);
        await client.query("DELETE FROM board_pictures WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_versions WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_notices WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_walks WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_media WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_followers WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_activity WHERE board = ANY($1)", [boards]);
        await client.query("DELETE FROM board_stars WHERE board = ANY($1)", [boards]);
        return { commit: true, result: boards };
      });
      return names.length;
    },
    agentTokens: postgresTokenStore(pool),
    members: postgresMembership(pool),
    pictures: postgresPictures(pool),
    versions: postgresVersions(pool),
    notices: postgresNotices(pool),
    mail: postgresMail(pool),
    followers: postgresFollowers(pool),
    activity: postgresActivity(pool),
    templates: postgresTemplates(pool),
    links: postgresLinks(pool),
    walks: postgresWalks(pool),
    media: postgresMedia(pool),
    spaces: postgresSpaces(pool),
    stars: postgresStars(pool),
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
