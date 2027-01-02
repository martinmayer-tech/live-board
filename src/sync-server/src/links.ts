import { createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { MAX_NAME_LENGTH, visibleName } from "board-model";
import { z } from "zod";
import { AGENT_TOKEN_ISSUER, GUEST_TOKEN_TYPE } from "./agent-tokens.ts";
import { Unauthorised, type ConnectionUser } from "./auth.ts";
import type { GivenRole } from "./membership.ts";

/** The open link of a board. Everyone who holds it enters with its role (ADR-0143). */
export interface BoardLink {
  id: string;
  board: string;
  role: GivenRole;
  /** The scrypt hash of the password, or null without one. */
  password: string | null;
  /** Counts the changes of the password. A guest from before the last one enters again. */
  epoch: number;
  /** Null for a link with no end. */
  expiresAt: Date | null;
}

export interface LinkSettings {
  role: GivenRole;
  expiresAt: Date | null;
  /** The hash of a new password, or null for none. Undefined keeps the old one. */
  password?: string | null;
}

/** Keeps at most one link for each board, by document name. `sync-server` owns the records. */
export interface LinkStore {
  /** The link of a board, also one past its end. */
  get(board: string): Promise<BoardLink | null>;
  byId(id: string): Promise<BoardLink | null>;
  /** Opens a link, or changes the open one. */
  save(board: string, settings: LinkSettings): Promise<BoardLink>;
  /** False when the board had none. */
  close(board: string): Promise<boolean>;
}

export const isOpen = (link: BoardLink, now = Date.now()): boolean => link.expiresAt === null || link.expiresAt.getTime() > now;

/** Keeps links in memory, for a server without PostgreSQL. */
export function createMemoryLinks(): LinkStore {
  const links = new Map<string, BoardLink>();
  return {
    get: (board) => Promise.resolve(links.get(board) ?? null),
    byId: (id) => Promise.resolve([...links.values()].find((link) => link.id === id) ?? null),
    save(board, { role, expiresAt, password }) {
      const old = links.get(board);
      const link = {
        id: old?.id ?? randomUUID(),
        board,
        role,
        expiresAt,
        password: password === undefined ? (old?.password ?? null) : password,
        epoch: (old?.epoch ?? 0) + (old && password === undefined ? 0 : 1),
      };
      links.set(board, link);
      return Promise.resolve(link);
    },
    close: (board) => Promise.resolve(links.delete(board)),
  };
}

const ID_BYTES = 16;
const MAC_BYTES = 16;
const mac = (secret: string, id: Buffer): Buffer => createHmac("sha256", secret).update("board-link:").update(id).digest().subarray(0, MAC_BYTES);

/** The code in the address of a link: its id and a signature. The owner gets the same one each time, and the table holds none. */
export function linkCode(secret: string, id: string): string {
  const bytes = Buffer.from(id.replaceAll("-", ""), "hex");
  return Buffer.concat([bytes, mac(secret, bytes)]).toString("base64url");
}

/** The id inside a code that this server made, or null. */
export function linkIdOf(secret: string, code: string): string | null {
  const bytes = Buffer.from(code, "base64url");
  if (bytes.length !== ID_BYTES + MAC_BYTES) return null;
  const id = bytes.subarray(0, ID_BYTES);
  if (!timingSafeEqual(mac(secret, id), bytes.subarray(ID_BYTES))) return null;
  return id.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

const KEY_BYTES = 32;
const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => scrypt(password.normalize("NFKC"), salt, KEY_BYTES, (err, key) => (err ? reject(err) : resolve(key))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await derive(password, salt)).toString("base64url")}`;
}

export async function isPassword(password: string, hash: string): Promise<boolean> {
  const [salt = "", key = ""] = hash.split(".");
  const expected = Buffer.from(key, "base64url");
  return expected.length === KEY_BYTES && timingSafeEqual(await derive(password, Buffer.from(salt, "base64url")), expected);
}

/** A guest gives their name again after this time. */
export const GUEST_MS = 7 * 86_400_000;
const GUEST_AUDIENCE = "guest";
const MARK = " (guest)";

/** The name of a guest as others read it. The mark keeps a guest from passing as a member. */
export function guestName(name: string): string {
  const shown = visibleName(name).trim().slice(0, MAX_NAME_LENGTH - MARK.length).replace(/[\uD800-\uDBFF]$/, "");
  return shown ? `${shown}${MARK}` : "Guest";
}

const key = (secret: string): Uint8Array => new TextEncoder().encode(secret);

/** A person who came through a link, with the token that says so. */
export async function signGuest(secret: string, link: BoardLink, name: string, now = Date.now()): Promise<{ token: string; user: ConnectionUser }> {
  const expiresAt = Math.floor(Math.min(now + GUEST_MS, link.expiresAt?.getTime() ?? Infinity) / 1000);
  const user = { userId: `guest:${randomUUID()}`, name: guestName(name), link: { id: link.id, epoch: link.epoch }, expiresAt: expiresAt * 1000 };
  const token = await new SignJWT({ name: user.name, link: link.id, epoch: link.epoch })
    .setProtectedHeader({ alg: "HS256", typ: GUEST_TOKEN_TYPE })
    .setIssuer(AGENT_TOKEN_ISSUER)
    .setAudience(GUEST_AUDIENCE)
    .setSubject(user.userId)
    .setExpirationTime(expiresAt)
    .sign(key(secret));
  return { token, user };
}

const guestClaims = z.object({ sub: z.string().startsWith("guest:"), name: z.string().min(1), link: z.uuid(), epoch: z.number().int(), exp: z.number() });

/** Checks the signature and the end of a guest token. The caller still checks the link. */
export async function verifyGuest(secret: string | undefined, token: string): Promise<ConnectionUser> {
  try {
    const { payload } = await jwtVerify(token, key(secret ?? ""), { issuer: AGENT_TOKEN_ISSUER, audience: GUEST_AUDIENCE, algorithms: ["HS256"], typ: GUEST_TOKEN_TYPE });
    const { sub, name, link, epoch, exp } = guestClaims.parse(payload);
    return { userId: sub, name, link: { id: link, epoch }, expiresAt: exp * 1000 };
  } catch {
    throw new Unauthorised();
  }
}
