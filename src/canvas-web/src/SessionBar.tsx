import { timeLeft, type Timer, type Turns } from "board-model";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { BoardComments } from "./board-comments.ts";
import type { BoardEditor } from "./board-editor.ts";
import { clockText, initials, type BoardSession, type Person } from "./board-session.ts";
import { Icon } from "./Icon.tsx";
import { VOLUMES, volumeChoice } from "./kept-choice.ts";
import { PollCard } from "./PollCard.tsx";
import { SessionPanel } from "./SessionPanel.tsx";

const MINUTE = 60_000;
const SHOWN_PEOPLE = 5;

/** The time that is left, a few times a second while the timer runs. */
function useTimeLeft(timer: Timer): number {
  const [now, setNow] = useState(() => Date.now());
  const running = timer.endsAt !== 0;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [running, timer]);
  return timeLeft(timer, Math.max(now, timer.endsAt - timer.left));
}

function TimerPill({ timer, session, readOnly, onEnd }: { timer: Timer; session: BoardSession; readOnly: boolean; onEnd: (() => void) | undefined }) {
  const left = useTimeLeft(timer);
  const over = left === 0;
  const ran = useRef(false);
  useEffect(() => {
    // A page that opens after the end stays silent.
    if (over && ran.current) onEnd?.();
    ran.current = !over;
  }, [over, onEnd]);
  const paused = timer.endsAt === 0;
  return (
    <div className={left === 0 ? "bar session-pill over" : "bar session-pill"} data-testid="timer">
      <span role="timer" aria-label="Time left" className="clock">{clockText(left)}</span>
      <span role="status" className={left === 0 ? "" : "visually-hidden"}>{left === 0 ? "Time is up" : ""}</span>
      {left > 0 && !readOnly && (
        <button type="button" className="icon-button" aria-label={paused ? "Go on" : "Pause"} title={paused ? "Go on" : "Pause"} onClick={() => (paused ? session.resume() : session.pause())}>
          <Icon name={paused ? "play" : "pause"} size={18} />
        </button>
      )}
      {!readOnly && (
        <>
          <button type="button" className="text-button" onClick={() => session.addTime(MINUTE)}>+1 min</button>
          <button type="button" className="icon-button" aria-label="Stop the timer" title="Stop the timer" onClick={() => session.stopTimer()}>
            <Icon name="close" size={18} />
          </button>
        </>
      )}
    </div>
  );
}

function People({ people, following, session }: { people: readonly Person[]; following: number; session: BoardSession }) {
  return (
    <div className="bar people" role="group" aria-label="People on this board" data-testid="people">
      {people.slice(0, SHOWN_PEOPLE).map(({ clientId, name, colour }) => {
        const followed = clientId === following;
        const label = followed ? `Stop following ${initials(name)}, ${name}` : `Follow ${initials(name)}, ${name}`;
        return (
          <button key={clientId} type="button" className="person" style={{ background: colour }} aria-label={label} title={label} aria-pressed={followed} onClick={() => session.follow(followed ? 0 : clientId)}>
            {initials(name)}
          </button>
        );
      })}
      {people.length > SHOWN_PEOPLE && <span className="more-people">+{people.length - SHOWN_PEOPLE}</span>}
    </div>
  );
}

const nextOf = ({ names, at }: Turns): string | undefined => names[at + 1];

function TurnPill({ turns, session, readOnly }: { turns: Turns; session: BoardSession; readOnly: boolean }) {
  const next = nextOf(turns);
  return (
    <div className="bar session-pill" data-testid="turns">
      <span role="status"><strong>{turns.names[turns.at]}</strong> goes now, {turns.at + 1} of {turns.names.length}</span>
      {!readOnly && <button type="button" className="text-button" data-testid="turns-next" title={next ? `Next: ${next}` : "Everyone had a turn"} onClick={() => session.nextTurn()}>{next ? "Next person" : "Done"}</button>}
      {!readOnly && next && (
        <button type="button" className="icon-button" aria-label="Stop the turns" title="Stop the turns" onClick={() => session.endTurns()}>
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );
}

function RoomPill({ session }: { session: BoardSession }) {
  const { room } = session.state.get();
  const frame = session.item(room);
  const name = frame?.kind === "frame" && frame.text.trim() ? frame.text.trim().slice(0, 40) : "a frame without a name";
  return (
    <div className="bar session-pill" data-testid="room">
      <span role="status">Your group works in <strong>{name}</strong></span>
      <button type="button" className="text-button" onClick={() => session.goToRoom()}>Show it</button>
    </div>
  );
}

const VOLUME_NAMES: Readonly<Record<string, string>> = { "0": "Off", "0.25": "Quiet", "0.5": "Medium", "0.75": "Loud", "1": "Loudest" };

/** Each person sets how loud the music is for them alone. */
function MusicPill() {
  const volume = volumeChoice();
  const { value } = useSyncExternalStore(volume.state.subscribe, volume.state.get);
  return (
    <div className="bar session-pill" data-testid="music">
      <label>
        Music <select data-testid="volume" value={value} onChange={(e) => volume.choose(e.target.value as typeof value)}>
          {VOLUMES.map((each) => <option key={each} value={each}>{VOLUME_NAMES[each]}</option>)}
        </select>
      </label>
    </div>
  );
}

/** What a person who can't change the board may do. */
function Standing({ comments }: { comments: Pick<BoardComments, "state"> | undefined }) {
  const through = useSyncExternalStore(comments?.state.subscribe ?? never, () => comments?.state.get().through);
  return through ? "You can comment" : "View only";
}
const never = () => () => undefined;

/** The name of the board (as `children`), its people, and what the group does together, at the top left. */
export function SessionBar({ session, editor, comments, onTimeUp, children }: { session: BoardSession; editor: BoardEditor; comments?: Pick<BoardComments, "state">; onTimeUp?: () => void; children?: ReactNode }) {
  const { timer, round, vote, leader, people, following, talk, watching, turns, room, music, nameless } = useSyncExternalStore(session.state.subscribe, session.state.get);
  const { readOnly } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const [open, setOpen] = useState(false);
  const leading = people.find((person) => person.clientId === (following || leader));
  const { dotsLeft } = session;
  return (
    <div className="session-bar">
      {children}
      {readOnly ? <div className="bar session-pill" data-testid="view-only"><Standing comments={comments} /></div> : (
        <div className="bar">
          <button type="button" className="icon-button" data-testid="session-toggle" aria-label="Run a session" title="Timer, votes, polls, groups, and music" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name="session" />
          </button>
          {open && <SessionPanel session={session} editor={editor} />}
        </div>
      )}
      {people.length > 0 && <People people={people} following={following} session={session} />}
      <div className="session-pills">
        {timer && <TimerPill timer={timer} session={session} readOnly={readOnly} onEnd={onTimeUp} />}
        {turns && <TurnPill turns={turns} session={session} readOnly={readOnly} />}
        {talk && !watching && session.presenter && (
          <div className="bar session-pill" data-testid="talk-note">
            <span role="status"><strong>{session.presenter.name}</strong> presents</span>
            <button type="button" className="text-button strong" data-testid="talk-join" onClick={() => session.watch(true)}>Watch</button>
          </div>
        )}
        {room !== "" && <RoomPill session={session} />}
        {music !== "" && <MusicPill />}
        {nameless && <div className="bar session-pill" role="status" data-testid="nameless-note">Names are hidden</div>}
        {round !== "" && <div className="bar session-pill" role="status" data-testid="private-note">Private writing. Others can&apos;t see your new notes yet</div>}
        {vote?.open && !readOnly && <div className="bar session-pill" role="status" data-testid="vote-note">{dotsLeft === 0 ? "No dots left. Press a dot to take it back" : `Press a note to vote. Dots left: ${dotsLeft}`}</div>}
        {following !== 0 && leading && (
          <div className="bar session-pill" role="status" data-testid="following-note" style={{ borderColor: leading.colour }}>
            Following {leading.name}. Move the board to stop
          </div>
        )}
      </div>
      <PollCard session={session} editor={editor} readOnly={readOnly} />
    </div>
  );
}
