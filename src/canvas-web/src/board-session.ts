import {
  answerPoll, authorMark, castVote, cellsOf, clearPoll, clearRooms, clearTimer, clearTurns, clearVote, closePoll, closeVote, isPrivate, joinCells, nextTurn, pauseTimer, readBallots, readPollResult, readPresence,
  readSession, roomOf, runTimer, setLeader, setMusic, setNameless, setPrivate, setTalk, startPoll, startRooms, startTurns, startVote, timeLeft, totalVotes, votesOf, ANSWERS_ROOT, BALLOTS_ROOT, MAX_QUESTION_LENGTH, SESSION_ROOT,
  type Activities, type BoardItem, type Poll, type PollResult, type Session, type View,
} from "board-model";
import type * as Y from "yjs";
import { NO_PICTURE } from "./board-pictures.ts";
import { Store } from "./board-state.ts";

/** What a person picks for the effort of a task. */
export const EFFORTS = ["0", "1", "2", "3", "5", "8", "13", "20", "40", "100", "?"];

export interface Person {
  clientId: number;
  name: string;
  colour: string;
}

export interface SessionView extends Session {
  /** The other people on the board. */
  people: readonly Person[];
  /** The awareness client whose view this page shows, or 0. */
  following: number;
  /** The dots of this person, by item. */
  mine: ReadonlyMap<string, number>;
  /** All dots, by item. The bars show them only once the vote is over. */
  totals: ReadonlyMap<string, number>;
  /** The answers to the poll. The bars show them only once the poll is over. */
  result: PollResult;
  /** The frame of this person's group, or `""`. */
  room: string;
  /** True when this page shows the slides of someone who presents. */
  watching: boolean;
}

/** The part of the Yjs awareness that a session reads. */
export interface Awareness {
  clientID: number;
  getStates(): Map<number, unknown>;
  on(event: "change", run: () => void): void;
  off(event: "change", run: () => void): void;
}

const EMPTY: SessionView = {
  timer: null, round: "", vote: null, leader: 0, talk: null, poll: null, turns: null, rooms: null, music: "", nameless: false,
  people: [], following: 0, mine: new Map(), totals: new Map(), result: { people: 0, mine: [], counts: [] }, room: "", watching: false,
};
const ROOTS = [SESSION_ROOT, BALLOTS_ROOT, ANSWERS_ROOT];

/** The text that covers a note from someone else during private writing. */
export const HIDDEN_TEXT = "Private for now";

/** True for an item that a vote is about. An empty shape is often the ground of an area. */
export const canVoteOn = (item: BoardItem): boolean => item.kind === "note" || ((item.kind === "shape" || item.kind === "card") && item.text.trim() !== "");

/** What the group does together, as this person sees it (ADR-0117). */
export class BoardSession {
  readonly state = new Store<SessionView>(EMPTY);
  /** Shows the view of the followed person. */
  onView: ((view: View) => void) | undefined;
  /** Shows the frame of this person's group. */
  onRoom: ((frame: string) => void) | undefined;
  /** The name of this person, for the order of turns. */
  myName = "";
  private items: ReadonlyMap<string, BoardItem> = new Map();
  private seen: View | undefined;
  private peopleKey = "[]";
  private readonly exists = (id: string) => this.items.has(id);
  private readonly read = () => this.refresh();
  private readonly readPeople = () => this.refreshPeople();

  constructor(
    private readonly doc: Y.Doc,
    private readonly awareness: Awareness | null,
    /** The id of this person, which stays the same after a reload. */
    private readonly me: string,
  ) {
    for (const root of ROOTS) doc.getMap(root).observe(this.read);
    awareness?.on("change", this.readPeople);
    this.refresh();
    this.refreshPeople();
  }

  /** A viewer sees the votes and gives none (ADR-0121). */
  private readOnly = false;

  setReadOnly(readOnly: boolean): void {
    this.readOnly = readOnly;
  }

  destroy(): void {
    for (const root of ROOTS) this.doc.getMap(root).unobserve(this.read);
    this.awareness?.off("change", this.readPeople);
  }

  /** The board changed, and with it the items that count in a vote. */
  setItems(items: readonly BoardItem[]): void {
    this.items = new Map(items.map((item) => [item.id, item]));
    if (this.state.get().vote) this.refresh();
  }

  item(id: string): BoardItem | undefined {
    return this.items.get(id);
  }

  private refresh(): void {
    const session = readSession(this.doc);
    const ballots = readBallots(this.doc, this.exists);
    const before = this.state.get();
    const same = <T extends object | null>(next: T, old: T): T => (JSON.stringify(next) === JSON.stringify(old) ? old : next);
    const rooms = same(session.rooms, before.rooms);
    const room = rooms && this.awareness ? roomOf(rooms, this.awareness.clientID) : "";
    this.state.set({
      ...session, timer: same(session.timer, before.timer), vote: same(session.vote, before.vote), mine: votesOf(ballots, this.me), totals: totalVotes(ballots),
      talk: same(session.talk, before.talk), poll: same(session.poll, before.poll), turns: same(session.turns, before.turns), rooms, room, result: same(readPollResult(this.doc, this.me), before.result),
    });
    if (room && rooms !== before.rooms) this.goToRoom();
    // A new leader takes everyone along, and each person can still leave.
    if (session.talk?.by !== before.talk?.by) this.watch(true);
    if (session.leader !== before.leader) this.follow(session.leader === this.awareness?.clientID ? 0 : session.leader);
  }

  private refreshPeople(): void {
    const people: Person[] = [];
    const { following } = this.state.get();
    let view: View | undefined;
    for (const [clientId, state] of this.awareness?.getStates() ?? []) {
      const presence = readPresence(state);
      if (!presence || clientId === this.awareness?.clientID) continue;
      people.push({ clientId, name: presence.user.name, colour: presence.user.colour });
      if (clientId === following) view = presence.view;
    }
    const key = JSON.stringify(people);
    const { leader } = this.state.get();
    const known = this.state.get().people.some((person) => person.clientId === leader);
    if (key !== this.peopleKey) {
      this.peopleKey = key;
      this.state.set({ people });
    }
    // A person who joins late meets the leader here.
    if (leader && !known && people.some((person) => person.clientId === leader)) this.follow(leader);
    else if (following && !people.some((person) => person.clientId === following)) this.follow(0);
    else if (view && JSON.stringify(view) !== JSON.stringify(this.seen)) {
      this.seen = view;
      this.onView?.(view);
    }
  }

  /** Shows what a person sees, until this person moves the board. 0 stops. */
  follow(clientId: number): void {
    this.seen = undefined;
    this.state.set({ following: clientId });
    if (clientId) this.refreshPeople();
  }

  get leads(): boolean {
    const { leader } = this.state.get();
    return leader !== 0 && leader === this.awareness?.clientID;
  }

  /** Brings everyone to this person's view, or lets them go. */
  lead(on: boolean): void {
    if (this.awareness) setLeader(this.doc, on ? this.awareness.clientID : 0);
  }

  // Talks

  /** The person who presents now, unless it is this one. */
  get presenter(): Person | undefined {
    const { talk, people } = this.state.get();
    return people.find(({ clientId }) => clientId === talk?.by);
  }

  get presents(): boolean {
    const { talk } = this.state.get();
    return talk !== null && talk.by === this.awareness?.clientID;
  }

  /** Shows a frame on every page. An empty id ends the talk, but never the talk of someone else. */
  present(frame: string): void {
    if (!this.awareness || this.readOnly || (!frame && !this.presents)) return;
    setTalk(this.doc, frame ? { by: this.awareness.clientID, frame } : null);
  }

  /** Comes along to the talk of someone else, or leaves it. */
  watch(on: boolean): void {
    this.state.set({ watching: on && this.state.get().talk !== null && !this.presents });
  }

  // Groups and turns

  /** Everyone here, with this person. */
  private get here(): Person[] {
    return [...(this.awareness ? [{ clientId: this.awareness.clientID, name: this.myName, colour: "" }] : []), ...this.state.get().people];
  }

  /** Spreads everyone over some frames. Each page then moves to its own. */
  splitInto(frames: readonly string[]): void {
    this.doc.transact(() => {
      // Nobody follows a leader out of their group.
      setLeader(this.doc, 0);
      startRooms(this.doc, frames, this.here.map(({ clientId }) => clientId));
    });
  }

  goToRoom(): void {
    const { room } = this.state.get();
    if (room) this.onRoom?.(room);
  }

  /** Ends the groups, and brings everyone to this person's view. */
  bringBack(): void {
    this.doc.transact(() => {
      clearRooms(this.doc);
      this.lead(true);
    });
  }

  drawTurns(): void {
    startTurns(this.doc, this.here.map(({ name }) => name));
  }

  nextTurn(): void {
    nextTurn(this.doc);
  }

  endTurns(): void {
    clearTurns(this.doc);
  }

  // Polls

  ask(poll: Pick<Poll, "kind" | "question" | "choices" | "item">): boolean {
    return startPoll(this.doc, poll);
  }

  /** Asks how large a task is (ADR-0150). Returns false while another poll runs. */
  askEffort(item: string, title: string): boolean {
    if (this.readOnly || this.state.get().poll?.open) return false;
    return this.ask({ kind: "one", question: `How many points? ${title}`.slice(0, MAX_QUESTION_LENGTH), choices: EFFORTS, item });
  }

  answer(said: readonly string[]): void {
    if (!this.readOnly) answerPoll(this.doc, this.me, said);
  }

  endPoll(): void {
    closePoll(this.doc);
  }

  clearPoll(): void {
    clearPoll(this.doc);
  }

  // Sound and names

  setMusic(music: Activities["music"]): void {
    setMusic(this.doc, music);
  }

  setNameless(on: boolean): void {
    setNameless(this.doc, on);
  }

  // Timer

  startTimer(ms: number, now = Date.now()): void {
    runTimer(this.doc, ms, now);
  }

  pause(now = Date.now()): void {
    pauseTimer(this.doc, now);
  }

  resume(now = Date.now()): void {
    const { timer } = this.state.get();
    if (timer) runTimer(this.doc, timer.left, now);
  }

  addTime(ms: number, now = Date.now()): void {
    const { timer } = this.state.get();
    if (!timer) return;
    runTimer(this.doc, timeLeft(timer, now) + ms, now);
    if (timer.endsAt === 0) pauseTimer(this.doc, now);
  }

  stopTimer(): void {
    clearTimer(this.doc);
  }

  // Private writing

  setPrivate(on: boolean): void {
    setPrivate(this.doc, on);
  }

  /** The mark for new items of this person in the current round. */
  get author(): string {
    return authorMark(this.state.get().round, this.me);
  }

  /** The item as this page shows it. A covered item is locked, so nobody opens, moves, or copies its text. */
  readonly mask = (item: BoardItem): BoardItem => {
    const { round, nameless } = this.state.get();
    if (!isPrivate(item, round, this.author)) return nameless && item.kind === "note" && item.author ? { ...item, author: "" } : item;
    if (item.kind === "image") return { ...item, picture: NO_PICTURE, alt: HIDDEN_TEXT, locked: true };
    if (item.kind === "web") return { ...item, url: "", title: HIDDEN_TEXT, about: "", site: "", cover: "", locked: true };
    if (item.kind === "media") return { ...item, file: NO_PICTURE, name: HIDDEN_TEXT, seconds: 0, cover: "", locked: true };
    if (item.kind === "table") return { ...item, cells: joinCells(cellsOf(item.cells).map((row) => row.map(() => ""))), locked: true };
    if (item.kind === "card") return { ...item, text: HIDDEN_TEXT, person: "", due: "", start: "", effort: 0, tags: "", steps: "", status: "todo", locked: true };
    if (!("text" in item) || item.text.trim() === "") return item.kind === "note" && item.tags ? { ...item, tags: "" } : item;
    return { ...item, text: HIDDEN_TEXT, locked: true, ...(item.kind === "note" ? { tags: "", author: "" } : {}) };
  };

  // Votes

  startVote(dots: number): void {
    startVote(this.doc, dots);
  }

  endVote(): void {
    closeVote(this.doc);
  }

  clearVote(): void {
    clearVote(this.doc);
  }

  get dotsLeft(): number {
    const { vote, mine } = this.state.get();
    return vote ? vote.dots - [...mine.values()].reduce((sum, dots) => sum + dots, 0) : 0;
  }

  /** Puts a dot on an item, or takes one back. Returns true when a vote is open for it, even with no dot left. */
  readonly vote = (item: BoardItem, by: 1 | -1 = 1): boolean => {
    if (this.readOnly || !this.state.get().vote?.open || !canVoteOn(item)) return false;
    castVote(this.doc, this.me, item.id, by, this.exists);
    return true;
  };

  /** The items with dots, from most to fewest. */
  get results(): [BoardItem, number][] {
    const { totals } = this.state.get();
    return [...totals].flatMap(([id, dots]): [BoardItem, number][] => {
      const item = this.items.get(id);
      return item ? [[item, dots]] : [];
    }).sort((a, b) => b[1] - a[1]);
  }
}

/** Minutes and seconds, such as 4:05. It rounds up, so a timer shows 0:00 only at its end. */
export function clockText(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The time that has passed. It rounds down, so a clock starts at 0:00. */
export const elapsedText = (ms: number): string => clockText(Math.floor(Math.max(0, ms) / 1000) * 1000);

const GUEST_KEY = "live-board:guest";

/** An id for a person without sign-in. It lasts as long as the tab. */
export function guestId(open: () => Pick<Storage, "getItem" | "setItem">, random: () => string): string {
  try {
    const store = open();
    const known = store.getItem(GUEST_KEY);
    if (known) return known;
    const id = random();
    store.setItem(GUEST_KEY, id);
    return id;
  } catch {
    // A browser can refuse storage. The id then lasts until a reload.
    return random();
  }
}

/** The letters of a name for its circle. */
export const initials = (name: string): string => name.replace(/ \(guest\)$/, "").split(/\s+/).slice(0, 2).map((word) => [...word][0] ?? "").join("").toUpperCase() || "?";
