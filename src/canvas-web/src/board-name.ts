import { BOARD_ID_PATTERN, ID_PATTERN } from "board-model";

export const DEFAULT_BOARD_NAME = "board:lobby";

/** An invite link is `#{board}?invite={code}`. Servers never see a fragment, so no log holds the code (ADR-0093). */
const INVITE_HASH = /^#([^?]+)\?invite=([A-Za-z0-9_-]{43})$/;

/** An open link is `#{board}?link={code}`. With `&embed`, another site shows the board inside its page (ADR-0143). */
const LINK_HASH = /^#([^?]+)\?link=([A-Za-z0-9_-]{43})(&embed)?$/;

/** A link to one object or comment is `#{board}?at={id}` (ADR-0148). */
const PLACE_HASH = /^#([^?]+)\?at=([^&]+)$/;

/** Maps a location hash such as `#team-a` to a Board name such as `board:team-a`. An invite after it doesn't count. */
export function boardNameFromHash(hash: string): string {
  const id = hash.replace(/^#/, "").replace(/\?.*$/, "").toLowerCase();
  return BOARD_ID_PATTERN.test(id) ? `board:${id}` : DEFAULT_BOARD_NAME;
}

/** True for the address with no board, which shows the home page (ADR-0121). */
export const isHome = (hash: string): boolean => hash === "" || hash === "#";

/** The invite code of a location hash, or null when it holds no whole code for a valid board. */
export function inviteFromHash(hash: string): string | null {
  const match = INVITE_HASH.exec(hash);
  return match?.[1] && match[2] && BOARD_ID_PATTERN.test(match[1].toLowerCase()) ? match[2] : null;
}

/** The link that an owner sends. `pageUrl` is the address of the open page. */
export function inviteLink(pageUrl: string, boardName: string, code: string): string {
  const { origin, pathname } = new URL(pageUrl);
  return `${origin}${pathname}#${boardIdOf(boardName)}?invite=${code}`;
}

/** The code of an open link in a location hash, or null. */
export function linkFromHash(hash: string): { code: string; embed: boolean } | null {
  const match = LINK_HASH.exec(hash);
  return match?.[1] && match[2] && BOARD_ID_PATTERN.test(match[1].toLowerCase()) ? { code: match[2], embed: match[3] !== undefined } : null;
}

/** The address that everyone may open. */
export function openLink(pageUrl: string, boardName: string, code: string): string {
  const { origin, pathname } = new URL(pageUrl);
  return `${origin}${pathname}#${boardIdOf(boardName)}?link=${code}`;
}

/** The object or the comment that a location hash names on a board, or null. */
export function placeFromHash(hash: string, boardName: string): string | null {
  const id = PLACE_HASH.exec(hash)?.[2] ?? "";
  return ID_PATTERN.test(id) && boardNameFromHash(hash) === boardName ? id : null;
}

export const placeHash = (board: string, id: string): string => `#${board}?at=${id}`;

export function placeLink(pageUrl: string, boardName: string, id: string): string {
  const { origin, pathname } = new URL(pageUrl);
  return `${origin}${pathname}${placeHash(boardIdOf(boardName), id)}`;
}

/** The HTML that shows the board of a link inside another site. */
export function embedCode(link: string): string {
  return `<iframe src="${link}&amp;embed" title="Live Board" width="800" height="500" style="border:0" allow="fullscreen"></iframe>`;
}

/** The hash of a new board. Its name is random, so nobody else opens it first. */
export function newBoardHash(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `#board-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/** The board id inside a Board name, as the agent token API takes it: `board:team-a` gives `team-a` (ADR-0063). */
export function boardIdOf(boardName: string): string {
  return boardName.replace(/^board:/, "");
}
