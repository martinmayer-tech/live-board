import type { Notice } from "./notices.ts";

/** One thing that waits for a person, with the name of its board. */
export type NewsItem = Pick<Notice, "board" | "thread" | "kind" | "author" | "words"> & { title: string };

export interface Letter {
  subject: string;
  text: string;
  html: string;
}

const WHAT: Readonly<Record<Notice["kind"], string>> = {
  mention: "named you in a comment",
  answer: "answered you",
  follow: "wrote a comment",
  object: "named you",
  card: "gave you a task",
};
const MAX_LISTED = 20;

const escapes: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (sign) => escapes[sign] as string);

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const nameOf = ({ title, board }: NewsItem): string => oneLine(title) || board.slice("board:".length);

/** Where the page shows a board at one thread or object. */
export const placeLink = (pageUrl: string, board: string, id: string): string => `${pageUrl}/#${board.slice("board:".length)}?at=${id}`;

/** Writes the mail with all that waits for a person (ADR-0148). */
export function writeLetter(news: readonly NewsItem[], pageUrl: string, stopLink: string): Letter {
  const [first] = news;
  if (!first) throw new Error("a letter needs news");
  const line = (item: NewsItem) => `${oneLine(item.author)} ${WHAT[item.kind]} on ${nameOf(item)}`;
  const subject = news.length === 1 ? line(first) : `${news.length} new things for you on Live Board`;
  const shown = news.slice(0, MAX_LISTED);
  const more = news.length - shown.length;
  const rest = more > 0 ? `${more} more on your home page` : "";
  const end = "You get this mail because people on your boards call you.";
  const text = [
    ...shown.map((item) => [line(item), ...(item.words ? [`  ${oneLine(item.words)}`] : []), `  ${placeLink(pageUrl, item.board, item.thread)}`].join("\n")),
    ...(rest ? [`${rest}: ${pageUrl}/`] : []),
    `--\n${end}\nStop these mails: ${stopLink}`,
  ].join("\n\n");
  const words = (item: NewsItem) => (item.words ? `<p style="margin:4px 0;color:#57606a">${escapeHtml(oneLine(item.words))}</p>` : "");
  const html = [
    '<!doctype html><html lang="en"><body style="margin:0;padding:24px;font:16px/1.5 sans-serif;color:#1f2328;background:#ffffff">',
    ...shown.map((item) => `<div style="margin:0 0 20px"><strong>${escapeHtml(line(item))}</strong>${words(item)}<a href="${escapeHtml(placeLink(pageUrl, item.board, item.thread))}">Open it on the board</a></div>`),
    rest && `<p><a href="${escapeHtml(pageUrl)}/">${rest}</a></p>`,
    `<p style="font-size:13px;color:#57606a">${end} <a href="${escapeHtml(stopLink)}">Stop these mails</a></p></body></html>`,
  ].join("\n");
  return { subject, text, html };
}
