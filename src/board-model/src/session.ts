import type * as Y from "yjs";
import { copyActivities, readActivities, type Activities } from "./activities.ts";
import { generateId } from "./notes.ts";
import { fieldsOf, isId, whole } from "./read-values.ts";

/** What a group does together right now: a timer, private writing, a vote, and a view to follow (ADR-0117). */
export const SESSION_ROOT = "session";
export const BALLOTS_ROOT = "ballots";
export const MAX_TIMER_MS = 24 * 60 * 60 * 1000;
export const MAX_DOTS = 20;
const MAX_VOTER_KEY = 400;

/** A running timer has the time when it ends. A paused one has `endsAt` 0, and the time that is left. */
export interface Timer {
  endsAt: number;
  left: number;
}
export interface Vote {
  id: string;
  dots: number;
  open: boolean;
}
/** A talk that plays on each page: the awareness client of the presenter, and the frame that shows (ADR-0146). */
export interface Talk {
  by: number;
  frame: string;
}
export interface Session extends Activities {
  timer: Timer | null;
  /** The id of the current round of private writing, or `""`. */
  round: string;
  vote: Vote | null;
  /** The awareness client that everyone follows, or 0. */
  leader: number;
  talk: Talk | null;
}

function readTimer(value: unknown): Timer | null {
  const { endsAt, left } = fieldsOf(value);
  return whole(endsAt, 0, Number.MAX_SAFE_INTEGER) && whole(left, 0, MAX_TIMER_MS) ? { endsAt, left } : null;
}

function readVote(value: unknown): Vote | null {
  const { id, dots, open } = fieldsOf(value);
  return isId(id) && whole(dots, 1, MAX_DOTS) && typeof open === "boolean" ? { id, dots, open } : null;
}

function readTalk(value: unknown): Talk | null {
  const { by, frame } = fieldsOf(value);
  return whole(by, 1, 0xffffffff) && isId(frame) ? { by, frame } : null;
}

/** Any peer can write these roots, so a bad value reads as nothing. */
export function readSession(doc: Y.Doc): Session {
  const root = doc.getMap<unknown>(SESSION_ROOT);
  const [round, leader] = [root.get("round"), root.get("leader")];
  return {
    ...readActivities(doc),
    timer: readTimer(root.get("timer")),
    round: isId(round) ? round : "",
    vote: readVote(root.get("vote")),
    leader: whole(leader, 0, 0xffffffff) ? leader : 0,
    talk: readTalk(root.get("talk")),
  };
}

function write<K extends keyof Session>(doc: Y.Doc, field: K, value: Session[K]): void {
  doc.getMap<unknown>(SESSION_ROOT).set(field, value);
}

/** The time that a timer has left, and 0 once it is over. */
export function timeLeft(timer: Timer, now: number): number {
  return timer.endsAt === 0 ? timer.left : Math.min(MAX_TIMER_MS, Math.max(0, timer.endsAt - now));
}

/** Starts a timer, or starts it again after a pause. */
export function runTimer(doc: Y.Doc, ms: number, now: number): void {
  const left = Math.max(0, Math.min(MAX_TIMER_MS, Math.round(ms)));
  write(doc, "timer", { endsAt: now + left, left });
}

export function pauseTimer(doc: Y.Doc, now: number): void {
  const { timer } = readSession(doc);
  if (timer) write(doc, "timer", { endsAt: 0, left: timeLeft(timer, now) });
}

export function clearTimer(doc: Y.Doc): void {
  write(doc, "timer", null);
}

/** Shows a frame on every page, or ends the talk. */
export function setTalk(doc: Y.Doc, talk: Talk | null): void {
  write(doc, "talk", talk);
}

/** Starts a round of private writing, or ends it and shows every note. */
export function setPrivate(doc: Y.Doc, on: boolean): void {
  write(doc, "round", on ? generateId().slice(0, 10) : "");
}

function fnv(text: string, seed: number): string {
  let hash = seed;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash.toString(36);
}

/** The mark on what a person writes in a round. It holds no name, and says nothing after the round (ADR-0117). */
export function authorMark(round: string, person: string): string {
  return round && `${round}_${fnv(person, 0x811c9dc5)}${fnv(person, 0x1234567)}`;
}

/** True for an item that someone else wrote in the current round. */
export function isPrivate(item: { by: string }, round: string, mark: string): boolean {
  return round !== "" && item.by !== mark && item.by.startsWith(`${round}_`);
}

export function setLeader(doc: Y.Doc, client: number): void {
  write(doc, "leader", client);
}

const ballots = (doc: Y.Doc): Y.Map<unknown> => doc.getMap<unknown>(BALLOTS_ROOT);
const ballotKey = (vote: string, voter: string, item: string): string => `${vote}:${encodeURIComponent(voter)}:${item}`;

/** Starts a vote, and drops the dots of the last one. */
export function startVote(doc: Y.Doc, dots: number): void {
  doc.transact(() => {
    ballots(doc).clear();
    write(doc, "vote", { id: generateId().slice(0, 10), dots: Math.max(1, Math.min(MAX_DOTS, Math.round(dots))), open: true });
  });
}

/** Ends the vote, and shows the result. */
export function closeVote(doc: Y.Doc): void {
  const { vote } = readSession(doc);
  if (vote) write(doc, "vote", { ...vote, open: false });
}

export function clearVote(doc: Y.Doc): void {
  doc.transact(() => {
    ballots(doc).clear();
    write(doc, "vote", null);
  });
}

/**
 * The dots of each person, by item. It counts only items that exist, and no more dots than each person has.
 * A page that writes too many dots gains nothing, since every page drops the same ones.
 */
export function readBallots(doc: Y.Doc, exists: (item: string) => boolean): Map<string, Map<string, number>> {
  const people = new Map<string, Map<string, number>>();
  const { vote } = readSession(doc);
  if (!vote) return people;
  const root = ballots(doc);
  for (const key of [...root.keys()].sort()) {
    const [id, voter, item, more] = key.split(":");
    const count = root.get(key);
    if (id !== vote.id || !voter || voter.length > MAX_VOTER_KEY || !item || more !== undefined || !exists(item) || !whole(count, 1, MAX_DOTS)) continue;
    const own = people.get(voter) ?? new Map<string, number>();
    const used = [...own.values()].reduce((sum, dots) => sum + dots, 0);
    const counted = Math.min(count, vote.dots - used);
    if (counted > 0) people.set(voter, own.set(item, counted));
  }
  return people;
}

/** The dots of one person, by item. */
export function votesOf(people: ReturnType<typeof readBallots>, voter: string): ReadonlyMap<string, number> {
  return people.get(encodeURIComponent(voter)) ?? new Map<string, number>();
}

/** All dots on each item. */
export function totalVotes(people: ReturnType<typeof readBallots>): Map<string, number> {
  const totals = new Map<string, number>();
  for (const own of people.values()) for (const [item, dots] of own) totals.set(item, (totals.get(item) ?? 0) + dots);
  return totals;
}

/** Adds one dot of a person to an item, or takes one away. Returns false when the vote is over, or no dot is left. */
export function castVote(doc: Y.Doc, voter: string, item: string, by: 1 | -1, exists: (item: string) => boolean): boolean {
  const { vote } = readSession(doc);
  if (!vote?.open || !exists(item)) return false;
  const own = votesOf(readBallots(doc, exists), voter);
  const [here, used] = [own.get(item) ?? 0, [...own.values()].reduce((sum, dots) => sum + dots, 0)];
  if (here + by < 0 || used + by > vote.dots) return false;
  const key = ballotKey(vote.id, voter, item);
  if (here + by === 0) ballots(doc).delete(key);
  else ballots(doc).set(key, here + by);
  return true;
}

/** Copies the session into a rebuilt board, with the dots of the current vote (ADR-0078). */
export function copySession(from: Y.Doc, to: Y.Doc): void {
  const session = readSession(from);
  if (session.timer) write(to, "timer", session.timer);
  if (session.round) write(to, "round", session.round);
  if (session.leader) write(to, "leader", session.leader);
  if (session.talk) write(to, "talk", session.talk);
  copyActivities(from, to);
  if (!session.vote) return;
  write(to, "vote", session.vote);
  for (const [voter, own] of readBallots(from, () => true)) {
    for (const [item, dots] of own) ballots(to).set(`${session.vote.id}:${voter}:${item}`, dots);
  }
}
