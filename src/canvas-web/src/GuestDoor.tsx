import { MAX_NAME_LENGTH } from "board-model";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { TokenApiError } from "./agent-tokens.ts";
import { createMemberClient } from "./board-members.ts";
import { enterAsGuest, type GuestPass, type PassKeep } from "./guest-pass.ts";
import type { SyncAuth } from "./sync.ts";

/** A pass that the server refuses this soon after it gave it won't work the next time either. */
const SETTLED_MS = 5000;

/** Fixed sentences per reason. The page never shows text from the server. */
const REASONS: Record<string, string> = {
  "link-closed": "This link is closed or past its end. Ask the person who sent it for a new one.",
  "password-wrong": "This password isn't right.",
  "too-many-requests": "Too many people tried this link. Wait a minute, then try again.",
};
const OFFLINE = "The page can't reach the server. Try again soon.";

interface GuestDoorProps {
  base: string;
  boardName: string;
  link: { code: string; embed: boolean };
  keep: PassKeep;
  /** The signed-in person, if there is one. A member enters as themselves. */
  person: SyncAuth | undefined;
  signIn: () => void;
  /** Runs for a member, whose own account opens the board. */
  onMember: () => void;
  /** The board for a guest. */
  children: (auth: SyncAuth) => ReactNode;
}

/** Lets a person in through an open link, with a name alone or with the password too (ADR-0143). */
export function GuestDoor({ base, boardName, link: { code, embed }, keep, person, signIn, onMember, children }: GuestDoorProps) {
  // The pass, and when the server gave it. A pass from an earlier visit counts as old.
  const [held, setHeld] = useState<{ pass: GuestPass; at: number } | null>(() => {
    const pass = keep.get(code);
    return pass && { pass, at: 0 };
  });
  const [name, setName] = useState(() => person?.name ?? keep.name());
  const [password, setPassword] = useState("");
  const [asksPassword, setAsksPassword] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  // A signed-in person or an embedded board answers no question at the door.
  const [waiting, setWaiting] = useState(person !== undefined || embed);

  const enter = useCallback(
    async (as: string, secret?: string) => {
      setReason(null);
      try {
        const next = await enterAsGuest(base, { code, name: as, ...(secret ? { password: secret } : {}) });
        keep.set(code, next);
        setHeld({ pass: next, at: Date.now() });
      } catch (error) {
        const refusal = error instanceof TokenApiError ? error.code : "offline";
        if (refusal === "password-needed" || refusal === "password-wrong") setAsksPassword(true);
        setReason(refusal === "password-needed" ? null : refusal);
      }
      setWaiting(false);
    },
    [base, code, keep],
  );

  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || (!person && !embed)) return;
    arrived.current = true;
    const member = person ? createMemberClient(base, boardName, person.token).access().then(() => true, () => false) : Promise.resolve(false);
    void member.then((known) => {
      if (known) return onMember();
      if (!keep.get(code)) return enter(person?.name ?? "");
      setWaiting(false);
    });
  }, [person, embed, base, boardName, code, keep, enter, onMember]);

  const auth = useMemo<SyncAuth | undefined>(() => {
    if (!held) return undefined;
    const { pass, at } = held;
    return {
      token: () => Promise.resolve(pass.token),
      subject: pass.userId,
      name: pass.name,
      guest: true,
      // The board of a stranger leaves nothing on the computer.
      keepsNoCopy: true,
      onRefused: () => {
        keep.drop(code);
        setHeld(null);
        if (Date.now() - at < SETTLED_MS) setReason("link-closed");
        else void enter(pass.name.replace(/ \(guest\)$/, ""));
      },
    };
  }, [held, keep, code, enter]);

  if (waiting) return null;
  if (auth) return children(auth);
  const closed = reason === "link-closed";
  const submit = () => {
    keep.setName(name.trim());
    void enter(name, password);
  };
  return (
    <div className="signed-out" data-testid="guest-door">
      <h1>{closed ? "This board is closed to you" : "Someone invites you to a board"}</h1>
      {reason && <p role="alert">{REASONS[reason] ?? OFFLINE}</p>}
      {!closed && (
        <form
          className="guest-form" onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {!embed && (
            <label>
              Your name
              <input data-testid="guest-name" autoFocus={!asksPassword} autoComplete="name" required maxLength={MAX_NAME_LENGTH} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          )}
          {asksPassword && (
            <label>
              Password of this board
              <input data-testid="guest-password" type="password" autoFocus autoComplete="off" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          )}
          <button type="submit" data-testid="guest-enter">Open the board</button>
        </form>
      )}
      {!embed && !person && <button type="button" data-testid="sign-in" onClick={signIn}>Sign in instead</button>}
    </div>
  );
}
