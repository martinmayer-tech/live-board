import type * as Y from "yjs";
import { generateId } from "./notes.ts";
import { fieldsOf, isId, listOf, whole } from "./read-values.ts";
import { visibleName, visibleText } from "./visible-text.ts";

/** What a group does together beside a timer and a vote: polls, turns, groups, music, and work without names (ADR-0145). */
export const ANSWERS_ROOT = "answers";
export const MAX_QUESTION_LENGTH = 200;
export const MAX_CHOICE_LENGTH = 80;
export const MAX_CHOICES = 12;
/** How many words of their own one person adds to a poll. */
export const MAX_OWN_WORDS = 3;
export const MAX_TURNS = 200;
export const MAX_ROOMS = 50;
const MAX_ROOM_PEOPLE = 1000;
const MAX_ANSWER_LENGTH = (MAX_CHOICE_LENGTH + 1) * MAX_OWN_WORDS;
const MAX_VOTER_KEY = 400;
const SESSION_ROOT = "session";

export const POLL_KINDS = ["one", "many", "words"] as const;
export type PollKind = (typeof POLL_KINDS)[number];
export const MUSIC = ["calm", "focus", "bright"] as const;
export type Music = (typeof MUSIC)[number];

export interface Poll {
  id: string;
  kind: PollKind;
  question: string;
  /** Empty for a poll that asks for own words. */
  choices: readonly string[];
  open: boolean;
  /** The task that people estimate (ADR-0150). */
  item?: string;
}
/** People in an order, and the place of the person whose turn it is. */
export interface Turns {
  names: readonly string[];
  at: number;
}
/** Frames that each hold a group, and the group of each awareness client. */
export interface Rooms {
  frames: readonly string[];
  of: Readonly<Record<string, number>>;
}
export interface Activities {
  poll: Poll | null;
  turns: Turns | null;
  rooms: Rooms | null;
  music: Music | "";
  nameless: boolean;
}

const line = (value: unknown, limit: number): string => (typeof value === "string" ? visibleText(value, limit).trim() : "");

function readPoll(value: unknown): Poll | null {
  const { id, kind, question, choices, open, item } = fieldsOf(value);
  const known = POLL_KINDS.find((each) => each === kind);
  const asked = line(question, MAX_QUESTION_LENGTH);
  const listed = listOf(choices, MAX_CHOICES).map((choice) => line(choice, MAX_CHOICE_LENGTH));
  if (!isId(id) || !known || !asked || typeof open !== "boolean" || listed.includes("") || (known === "words" ? listed.length > 0 : listed.length < 2)) return null;
  return { id, kind: known, question: asked, choices: listed, open, ...(isId(item) ? { item } : {}) };
}

function readTurns(value: unknown): Turns | null {
  const { names, at } = fieldsOf(value);
  const people = listOf(names, MAX_TURNS).map((name) => (typeof name === "string" ? visibleName(name) : ""));
  return people.length > 0 && !people.includes("") && whole(at, 0, people.length - 1) ? { names: people, at } : null;
}

function readRooms(value: unknown): Rooms | null {
  const { frames, of } = fieldsOf(value);
  const listed = listOf(frames, MAX_ROOMS);
  if (listed.length === 0 || !listed.every(isId)) return null;
  const people = Object.entries(fieldsOf(of)).slice(0, MAX_ROOM_PEOPLE).filter((entry): entry is [string, number] => whole(entry[1], 0, listed.length - 1));
  return { frames: listed, of: Object.fromEntries(people) };
}

/** Any peer can write these fields, so a bad value reads as nothing. */
export function readActivities(doc: Y.Doc): Activities {
  const root = doc.getMap<unknown>(SESSION_ROOT);
  return {
    poll: readPoll(root.get("poll")),
    turns: readTurns(root.get("turns")),
    rooms: readRooms(root.get("rooms")),
    music: MUSIC.find((each) => each === root.get("music")) ?? "",
    nameless: root.get("nameless") === true,
  };
}

function write<K extends keyof Activities>(doc: Y.Doc, field: K, value: Activities[K]): void {
  doc.getMap<unknown>(SESSION_ROOT).set(field, value);
}

const answers = (doc: Y.Doc): Y.Map<unknown> => doc.getMap<unknown>(ANSWERS_ROOT);

/** Asks everyone a question, and drops the answers to the last one. Returns false for a question that lacks words or choices. */
export function startPoll(doc: Y.Doc, { kind, question, choices, item }: Pick<Poll, "kind" | "question" | "choices" | "item">): boolean {
  const listed = kind === "words" ? [] : [...new Set(choices.map((choice) => line(choice, MAX_CHOICE_LENGTH)).filter(Boolean))];
  const poll = readPoll({ id: generateId().slice(0, 10), kind, question, choices: listed, open: true, item });
  if (!poll) return false;
  doc.transact(() => {
    answers(doc).clear();
    write(doc, "poll", poll);
  });
  return true;
}

/** Ends the poll, and shows the answers. */
export function closePoll(doc: Y.Doc): void {
  const { poll } = readActivities(doc);
  if (poll) write(doc, "poll", { ...poll, open: false });
}

export function clearPoll(doc: Y.Doc): void {
  doc.transact(() => {
    answers(doc).clear();
    write(doc, "poll", null);
  });
}

/** What a stored answer says, as the words of the choices or of the person. */
function answerOf({ kind, choices }: Poll, value: unknown): string[] {
  if (typeof value !== "string" || value.length > MAX_ANSWER_LENGTH) return [];
  const parts = [...new Set(value.split(","))];
  if (kind === "words") return parts.slice(0, MAX_OWN_WORDS).map((part) => line(part, MAX_CHOICE_LENGTH)).filter(Boolean);
  return parts.slice(0, kind === "one" ? 1 : MAX_CHOICES).flatMap((part) => choices.find((_, i) => String(i) === part) ?? []);
}

const answerKey = (poll: string, voter: string): string => `${poll}:${encodeURIComponent(voter)}`;

/** Answers for one person, in place of what they said before. No answer takes theirs back. Returns false when the poll is over. */
export function answerPoll(doc: Y.Doc, voter: string, said: readonly string[]): boolean {
  const { poll } = readActivities(doc);
  if (!poll?.open) return false;
  const value = poll.kind === "words"
    ? said.slice(0, MAX_OWN_WORDS).map((words) => line(words.replaceAll(",", " "), MAX_CHOICE_LENGTH)).filter(Boolean).join(",")
    : poll.choices.flatMap((choice, i) => (said.includes(choice) ? [i] : [])).join(",");
  const key = answerKey(poll.id, voter);
  if (value === "") answers(doc).delete(key);
  else answers(doc).set(key, value);
  return true;
}

export interface PollResult {
  /** How many people answered. */
  people: number;
  /** What one person said. */
  mine: readonly string[];
  /** Each choice with its answers. Own words come from the most to the fewest. */
  counts: readonly (readonly [words: string, count: number])[];
}

/** Every page counts the same answers in the same order. */
export function readPollResult(doc: Y.Doc, voter: string): PollResult {
  const { poll } = readActivities(doc);
  if (!poll) return { people: 0, mine: [], counts: [] };
  const counts = new Map(poll.choices.map((choice): [string, number] => [choice, 0]));
  const shown = new Map<string, string>();
  const own = answerKey(poll.id, voter);
  let [people, mine] = [0, [] as string[]];
  for (const key of [...answers(doc).keys()].sort()) {
    const [id, who, more] = key.split(":");
    if (id !== poll.id || !who || who.length > MAX_VOTER_KEY || more !== undefined) continue;
    const said = answerOf(poll, answers(doc).get(key));
    if (said.length === 0) continue;
    people++;
    if (key === own) mine = said;
    for (const words of said) {
      // "Trust" and "trust" are one word.
      const as = poll.kind === "words" ? (shown.get(words.toLowerCase()) ?? words) : words;
      shown.set(words.toLowerCase(), as);
      counts.set(as, (counts.get(as) ?? 0) + 1);
    }
  }
  const listed = [...counts];
  if (poll.kind === "words") listed.sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  return { people, mine, counts: listed };
}

/** The average and the range of choices that are numbers, as in an estimate. */
export function rangeOf(counts: PollResult["counts"]): { average: number; low: number; high: number } | null {
  const given = counts.flatMap(([words, count]) => (count > 0 && /^\d+([.,]\d+)?$/.test(words) ? [[Number(words.replace(",", ".")), count] as const] : []));
  if (given.length === 0) return null;
  const numbers = given.map(([number]) => number);
  const answers = given.reduce((sum, [, count]) => sum + count, 0);
  return { average: given.reduce((sum, [number, count]) => sum + number * count, 0) / answers, low: Math.min(...numbers), high: Math.max(...numbers) };
}

/** The effort that most people chose. Where two lead alike, the larger one, because a surprise costs more than a rest. */
export function effortFrom(counts: PollResult["counts"]): number | undefined {
  const given = counts.flatMap(([words, count]) => (count > 0 && /^\d{1,3}([.,]\d+)?$/.test(words) ? [[Number(words.replace(",", ".")), count] as const] : []));
  return given.sort(([a, x], [b, y]) => y - x || b - a)[0]?.[0];
}

/** The same values in an order by chance. */
export function shuffled<T>(values: readonly T[], random: () => number = Math.random): T[] {
  const mixed = [...values];
  for (let i = mixed.length - 1; i > 0; i--) {
    const other = Math.floor(random() * (i + 1));
    [mixed[i], mixed[other]] = [mixed[other] as T, mixed[i] as T];
  }
  return mixed;
}

/** Puts people in an order by chance. */
export function startTurns(doc: Y.Doc, names: readonly string[], random?: () => number): void {
  write(doc, "turns", readTurns({ names: shuffled(names.slice(0, MAX_TURNS).filter((name) => visibleName(name) !== ""), random), at: 0 }));
}

/** Gives the turn to the next person. After the last one, the round is over. */
export function nextTurn(doc: Y.Doc): void {
  const { turns } = readActivities(doc);
  if (turns) write(doc, "turns", turns.at + 1 < turns.names.length ? { ...turns, at: turns.at + 1 } : null);
}

export function clearTurns(doc: Y.Doc): void {
  write(doc, "turns", null);
}

/** Spreads people over frames by chance, so that no two groups differ by more than one person. */
export function startRooms(doc: Y.Doc, frames: readonly string[], clients: readonly number[], random?: () => number): void {
  const listed = frames.slice(0, MAX_ROOMS);
  const of = Object.fromEntries(shuffled(clients, random).map((client, i) => [String(client), i % listed.length]));
  write(doc, "rooms", readRooms({ frames: listed, of }));
}

export function clearRooms(doc: Y.Doc): void {
  write(doc, "rooms", null);
}

/** The frame of one awareness client. A person who joins late gets a group too. */
export function roomOf({ frames, of }: Rooms, client: number): string {
  return frames[of[String(client)] ?? client % frames.length] as string;
}

export function setMusic(doc: Y.Doc, music: Activities["music"]): void {
  write(doc, "music", music);
}

/** Lets a group work without names, or shows them again. */
export function setNameless(doc: Y.Doc, on: boolean): void {
  write(doc, "nameless", on);
}

/** Copies the activities into a rebuilt board, with the answers of the current poll (ADR-0078). */
export function copyActivities(from: Y.Doc, to: Y.Doc): void {
  const { poll, turns, rooms, music, nameless } = readActivities(from);
  if (turns) write(to, "turns", turns);
  if (rooms) write(to, "rooms", rooms);
  if (music) write(to, "music", music);
  if (nameless) write(to, "nameless", nameless);
  if (!poll) return;
  write(to, "poll", poll);
  answers(from).forEach((value, key) => {
    if (key.startsWith(`${poll.id}:`) && answerOf(poll, value).length > 0) answers(to).set(key, value);
  });
}
