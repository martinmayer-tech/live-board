import type { AgentTokenRecord } from "./agent-tokens.ts";

/** A list stops here. Live records come first, and a person has at most 50 of them (ADR-0141). */
export const MAX_LISTED_TOKENS = 200;
/** The record of a token stays this long after the token's last day, revoked or not (ADR-0141). */
export const KEPT_TOKEN_MS = 30 * 86_400_000;

/** Keeps one record per agent token (ADR-0022). `sync-server` owns the records. */
export interface AgentTokenStore {
  create(record: AgentTokenRecord): Promise<void>;
  /** Creates the record only while its owner holds fewer than `max` live records, in one step. */
  createUnderCap(record: AgentTokenRecord, max: number): Promise<boolean>;
  /** The owner's records, live ones first and then the newest, up to `MAX_LISTED_TOKENS`. */
  list(ownerId: string, now?: Date): Promise<AgentTokenRecord[]>;
  get(id: string): Promise<AgentTokenRecord | null>;
  /** Sets `revokedAt` on the owner's live record. False if the record is missing, someone else's, or revoked. */
  revoke(ownerId: string, id: string, now?: Date): Promise<boolean>;
  /** Records that are neither revoked nor expired. */
  countLive(ownerId: string, now?: Date): Promise<number>;
  /** Deletes the records of tokens that expired before this time, and returns how many. */
  forgetExpired(before: Date): Promise<number>;
}

/** Keeps records in memory, for a server without PostgreSQL. A restart drops them, so their tokens stop working. */
export function createMemoryTokenStore(): AgentTokenStore {
  const records = new Map<string, AgentTokenRecord>();
  const copy = (record: AgentTokenRecord): AgentTokenRecord => ({ ...record, boards: [...record.boards] });
  const isLive = (record: AgentTokenRecord, now: Date): boolean => !record.revokedAt && record.expiresAt > now;
  const liveCount = (ownerId: string, now: Date): number =>
    [...records.values()].filter((record) => record.ownerId === ownerId && isLive(record, now)).length;
  return {
    create(record) {
      records.set(record.id, copy(record));
      return Promise.resolve();
    },
    createUnderCap(record, max) {
      // No await between the count and the write, so parallel calls can't both pass.
      if (liveCount(record.ownerId, record.createdAt) >= max) return Promise.resolve(false);
      records.set(record.id, copy(record));
      return Promise.resolve(true);
    },
    list(ownerId, now = new Date()) {
      return Promise.resolve(
        [...records.values()]
          .filter((record) => record.ownerId === ownerId)
          .sort((a, b) => Number(isLive(b, now)) - Number(isLive(a, now)) || b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, MAX_LISTED_TOKENS)
          .map(copy),
      );
    },
    get(id) {
      const record = records.get(id);
      return Promise.resolve(record ? copy(record) : null);
    },
    revoke(ownerId, id, now = new Date()) {
      const record = records.get(id);
      if (!record || record.ownerId !== ownerId || record.revokedAt) return Promise.resolve(false);
      record.revokedAt = now;
      return Promise.resolve(true);
    },
    countLive(ownerId, now = new Date()) {
      return Promise.resolve(liveCount(ownerId, now));
    },
    forgetExpired(before) {
      const old = [...records.values()].filter((record) => record.expiresAt < before);
      for (const { id } of old) records.delete(id);
      return Promise.resolve(old.length);
    },
  };
}
