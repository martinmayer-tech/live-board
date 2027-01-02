import { plainText, timeLeft, type Timer } from "board-model";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type { BoardComments } from "./board-comments.ts";
import type { BoardEditor } from "./board-editor.ts";
import { clockText, initials, type BoardSession, type Person } from "./board-session.ts";
import { Icon } from "./Icon.tsx";

const MINUTE = 60_000;
const SHOWN_PEOPLE = 5;
const SHOWN_RESULTS = 5;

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

function TimerPill({ timer, session, readOnly }: { timer: Timer; session: BoardSession; readOnly: boolean }) {
  const left = useTimeLeft(timer);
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

function VotePanel({ session, editor }: { session: BoardSession; editor: BoardEditor }) {
  const { vote } = session.state.get();
  const [dots, setDots] = useState(3);
  if (!vote) {
    return (
      <div className="panel-row">
        <label>
          Dots each <input type="number" min={1} max={20} value={dots} onChange={(e) => setDots(Math.max(1, Math.min(20, Math.round(Number(e.target.value)) || 1)))} />
        </label>
        <button type="button" className="text-button strong" data-testid="vote-start" onClick={() => session.startVote(dots)}>Start the vote</button>
      </div>
    );
  }
  if (vote.open) return <button type="button" className="text-button strong" data-testid="vote-end" onClick={() => session.endVote()}>End the vote, and show the result</button>;
  const { results } = session;
  return (
    <>
      {results.length === 0 ? <p>Nobody voted.</p> : (
        <ol className="vote-results" data-testid="vote-results">
          {results.slice(0, SHOWN_RESULTS).map(([item, count]) => (
            <li key={item.id}>
              <button type="button" className="text-button" onClick={() => { editor.select([item.id]); editor.zoomFit([item]); }}>
                <strong>{count}</strong> {"text" in item && item.text.trim() ? plainText(item.text).slice(0, 60) : "An empty note"}
              </button>
            </li>
          ))}
        </ol>
      )}
      <button type="button" className="text-button strong" data-testid="vote-clear" onClick={() => session.clearVote()}>Clear the vote</button>
    </>
  );
}

function Switch({ on, label, testId, onChange }: { on: boolean; label: string; testId: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="switch" data-testid={testId} onClick={() => onChange(!on)}>
      <span className="switch-track" />
      {label}
    </button>
  );
}

/** What a person who can't change the board may do. */
function Standing({ comments }: { comments: Pick<BoardComments, "state"> | undefined }) {
  const through = useSyncExternalStore(comments?.state.subscribe ?? never, () => comments?.state.get().through);
  return through ? "You can comment" : "View only";
}
const never = () => () => undefined;

/** The name of the board (as `children`), its people, and what the group does together, at the top left. */
export function SessionBar({ session, editor, comments, children }: { session: BoardSession; editor: BoardEditor; comments?: Pick<BoardComments, "state">; children?: ReactNode }) {
  const { timer, round, vote, leader, people, following } = useSyncExternalStore(session.state.subscribe, session.state.get);
  const { readOnly } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const [open, setOpen] = useState(false);
  const leading = people.find((person) => person.clientId === (following || leader));
  const { dotsLeft } = session;
  return (
    <div className="session-bar">
      {children}
      {readOnly ? <div className="bar session-pill" data-testid="view-only"><Standing comments={comments} /></div> : (
        <div className="bar">
          <button type="button" className="icon-button" data-testid="session-toggle" aria-label="Run a session" title="Timer, private writing, votes" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name="session" />
          </button>
          {open && (
            <div className="session-panel bar" role="group" aria-label="Run a session" data-testid="session-panel">
              <h2>Timer</h2>
              <div className="panel-row">
                {[1, 3, 5, 10, 15].map((minutes) => (
                  <button key={minutes} type="button" className="text-button" data-testid={`timer-${minutes}`} onClick={() => session.startTimer(minutes * MINUTE)}>{minutes} min</button>
                ))}
              </div>
              <h2>Writing</h2>
              <Switch on={round !== ""} label="Hide what others write" testId="private-toggle" onChange={(on) => session.setPrivate(on)} />
              <h2>Vote</h2>
              <VotePanel session={session} editor={editor} />
              <h2>View</h2>
              <Switch on={session.leads} label="Bring everyone to my view" testId="lead-toggle" onChange={(on) => session.lead(on)} />
            </div>
          )}
        </div>
      )}
      {people.length > 0 && <People people={people} following={following} session={session} />}
      {timer && <TimerPill timer={timer} session={session} readOnly={readOnly} />}
      {round !== "" && <div className="bar session-pill" role="status" data-testid="private-note">Private writing. Others can&apos;t see your new notes yet</div>}
      {vote?.open && !readOnly && <div className="bar session-pill" role="status" data-testid="vote-note">{dotsLeft === 0 ? "No dots left. Press a dot to take it back" : `Press a note to vote. Dots left: ${dotsLeft}`}</div>}
      {following !== 0 && leading && (
        <div className="bar session-pill" role="status" data-testid="following-note" style={{ borderColor: leading.colour }}>
          Following {leading.name}. Move the board to stop
        </div>
      )}
    </div>
  );
}
