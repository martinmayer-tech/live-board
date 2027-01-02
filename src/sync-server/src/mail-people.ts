import { randomBytes } from "node:crypto";
import type { Notice, NoticeStore } from "./notices.ts";

export const MAIL_CHOICES = ["soon", "daily", "never"] as const;
export type MailChoice = (typeof MAIL_CHOICES)[number];

/** A person who doesn't sign in for this long gets no more mail, and the server forgets their address. */
export const ADDRESS_MS = 90 * 86_400_000;
/** A little less than a day, so that a daily mail keeps its hour. */
const DAY_MS = 86_400_000 - 30 * 60_000;

/** The news of one person that no mail has carried yet. */
export interface Parcel {
  userId: string;
  address: string;
  /** Stops the mails to the person, without a sign-in. */
  stopCode: string;
  notices: Notice[];
  /** The time of this claim, which `release` takes back. */
  at: Date;
}

/** The people who get mail, and what the mails carried (ADR-0148). `sync-server` alone reads and writes it. */
export interface MailStore {
  /** Keeps the address of a person who signed in, or forgets it. */
  seen(userId: string, address: string | undefined): Promise<void>;
  read(userId: string): Promise<{ choice: MailChoice; address?: string }>;
  choose(userId: string, choice: MailChoice): Promise<void>;
  /** Ends the mails to the person with the code. False for an unknown code. */
  stop(code: string): Promise<boolean>;
  /** Takes the news of one person whose news waits since `before`. No other server takes the same. */
  claim(now: Date, before: Date, except: readonly string[]): Promise<Parcel | undefined>;
  /** Gives the news of a mail back that didn't go out. */
  release(parcel: Parcel): Promise<void>;
  /** Forgets the address of each person whom the server hasn't seen since a time. */
  forget(before: Date): Promise<void>;
}

export const newStopCode = (): string => randomBytes(32).toString("base64url");
export const lastDaily = (now: Date): Date => new Date(now.getTime() - DAY_MS);

interface MailPerson {
  address: string | undefined;
  choice: MailChoice;
  stopCode: string;
  mailedAt: Date | undefined;
  seenAt: Date;
}

/** The mail of a server without a database. */
export function createMemoryMail(notices: NoticeStore): MailStore {
  const people = new Map<string, MailPerson>();
  const mailed = new Map<string, Date>();
  const key = ({ board, userId, message, createdAt }: Notice) => JSON.stringify([board, userId, message, createdAt.getTime()]);
  const waiting = async (userId: string) => (await notices.list(userId)).filter((notice) => !mailed.has(key(notice)));
  const personOf = (userId: string): MailPerson => {
    const person = people.get(userId) ?? { address: undefined, choice: "soon", stopCode: newStopCode(), mailedAt: undefined, seenAt: new Date() };
    people.set(userId, person);
    return person;
  };
  return {
    seen(userId, address) {
      Object.assign(personOf(userId), { address, seenAt: new Date() });
      return Promise.resolve();
    },
    read(userId) {
      const { choice, address } = personOf(userId);
      return Promise.resolve({ choice, ...(address !== undefined && { address }) });
    },
    async choose(userId, choice) {
      const person = personOf(userId);
      const was = person.choice;
      person.choice = choice;
      // The mails begin with what comes next.
      if (was === "never") for (const notice of await waiting(userId)) mailed.set(key(notice), new Date());
    },
    stop(code) {
      const person = [...people.values()].find(({ stopCode }) => stopCode === code);
      if (person) person.choice = "never";
      return Promise.resolve(person !== undefined);
    },
    async claim(now, before, except) {
      for (const [userId, person] of people) {
        const { address, choice, stopCode, mailedAt } = person;
        if (address === undefined || choice === "never" || except.includes(userId)) continue;
        if (choice === "daily" && mailedAt && mailedAt > lastDaily(now)) continue;
        const own = await waiting(userId);
        if (!own.some(({ createdAt }) => createdAt <= before)) continue;
        for (const notice of own) mailed.set(key(notice), now);
        person.mailedAt = now;
        return { userId, address, stopCode, notices: own, at: now };
      }
      return undefined;
    },
    release({ userId, notices: own }) {
      for (const notice of own) mailed.delete(key(notice));
      personOf(userId).mailedAt = undefined;
      return Promise.resolve();
    },
    forget(before) {
      for (const person of people.values()) if (person.seenAt < before) person.address = undefined;
      return Promise.resolve();
    },
  };
}
