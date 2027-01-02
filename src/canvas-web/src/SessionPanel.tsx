import { MAX_CHOICES, MAX_CHOICE_LENGTH, MAX_QUESTION_LENGTH, plainText, type Activities, type PollKind } from "board-model";
import { useState, type ReactNode } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardSession } from "./board-session.ts";

const MINUTE = 60_000;
const SHOWN_RESULTS = 5;

export function Switch({ on, label, testId, onChange }: { on: boolean; label: string; testId: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="switch" data-testid={testId} onClick={() => onChange(!on)}>
      <span className="switch-track" />
      {label}
    </button>
  );
}

function VotePart({ session, editor }: { session: BoardSession; editor: BoardEditor }) {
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

const KIND_LABELS: Readonly<Record<PollKind, string>> = { one: "One answer", many: "Several answers", words: "Own words" };
/** Ready answers for an estimate. Each team knows one of them. */
export const DECKS: readonly (readonly [label: string, choices: readonly string[]])[] = [
  ["Points", ["0", "1", "2", "3", "5", "8", "13", "20", "?"]], ["Sizes", ["XS", "S", "M", "L", "XL", "?"]], ["Yes or no", ["Yes", "No", "Not sure"]],
];
/** Questions that open a session. */
export const OPENERS = [
  "What is one word for your week?", "What did you learn this month?", "What food could you eat each day?", "Where would you work for a year?", "What are you looking forward to?", "What is your first job in one word?",
  "Which sound do you like most?", "What would you teach this group?",
];

function PollPart({ session }: { session: BoardSession }) {
  const { poll } = session.state.get();
  const [question, setQuestion] = useState("");
  const [kind, setKind] = useState<PollKind>("one");
  const [choices, setChoices] = useState("");
  const [fault, setFault] = useState(false);
  if (poll) return <p>One poll runs at a time. Clear the poll on the board to ask the next one.</p>;
  const listed = choices.split("\n").map((choice) => choice.trim()).filter(Boolean);
  const ready = question.trim() !== "" && (kind === "words" || (listed.length >= 2 && listed.length <= MAX_CHOICES));
  const ask = () => {
    const asked = session.ask({ kind, question, choices: listed });
    setFault(!asked);
    if (!asked) return;
    setQuestion("");
    setChoices("");
  };
  return (
    <>
      <label className="panel-field">
        Question
        <input type="text" data-testid="poll-question" maxLength={MAX_QUESTION_LENGTH} value={question} onChange={(e) => setQuestion(e.target.value)} />
      </label>
      <button type="button" className="text-button" data-testid="poll-opener" onClick={() => { setQuestion(OPENERS[(OPENERS.indexOf(question) + 1) % OPENERS.length] as string); setKind("words"); }}>Suggest a question to open with</button>
      <label className="panel-field">
        Answers
        <select data-testid="poll-kind" value={kind} onChange={(e) => setKind(e.target.value as PollKind)}>
          {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {kind !== "words" && (
        <>
          <div className="panel-row" role="group" aria-label="Ready answers">
            {DECKS.map(([label, deck]) => <button key={label} type="button" className="text-button" onClick={() => setChoices(deck.join("\n"))}>{label}</button>)}
          </div>
          <label className="panel-field">
            One answer on each line, from 2 to {MAX_CHOICES}
            <textarea rows={4} data-testid="poll-choices" maxLength={MAX_CHOICES * (MAX_CHOICE_LENGTH + 1)} value={choices} onChange={(e) => setChoices(e.target.value)} />
          </label>
        </>
      )}
      {fault && <p role="alert">Write a question, and two answers that differ.</p>}
      <button type="button" className="text-button strong" data-testid="poll-start" disabled={!ready} onClick={ask}>Ask everyone</button>
    </>
  );
}

function GroupPart({ session, editor }: { session: BoardSession; editor: BoardEditor }) {
  const { rooms } = session.state.get();
  if (rooms) return <button type="button" className="text-button strong" data-testid="rooms-end" onClick={() => session.bringBack()}>End the groups, and bring everyone to my view</button>;
  const picked = editor.state.get().selected.filter((item) => item.kind === "frame");
  // A frame inside another one is part of its work, and no place for a group of its own.
  const frames = picked.length > 1 ? picked : editor.outerFrames();
  if (frames.length < 2) return <p>Add two frames or more, one for each group.</p>;
  return <button type="button" className="text-button strong" data-testid="rooms-start" onClick={() => session.splitInto(frames.map(({ id }) => id))}>Split everyone over {frames.length} frames</button>;
}

const MUSIC_LABELS: readonly (readonly [Activities["music"], string])[] = [["", "None"], ["calm", "Calm"], ["focus", "Focus"], ["bright", "Bright"]];

const Part = ({ title, children, name, open = false }: { title: string; children: ReactNode; name: string; open?: boolean }) => (
  <details className="session-part" open={open} data-testid={`part-${name}`}>
    <summary>{title}</summary>
    {children}
  </details>
);

/** What a person starts for the group (ADR-0117, ADR-0145). */
export function SessionPanel({ session, editor }: { session: BoardSession; editor: BoardEditor }) {
  const { round, music, nameless, turns } = session.state.get();
  return (
    <div className="session-panel scroll-panel bar" role="group" aria-label="Run a session" data-testid="session-panel">
      <Part title="Timer" name="timer" open>
        <div className="panel-row">
          {[1, 3, 5, 10, 15].map((minutes) => (
            <button key={minutes} type="button" className="text-button" data-testid={`timer-${minutes}`} onClick={() => session.startTimer(minutes * MINUTE)}>{minutes} min</button>
          ))}
        </div>
      </Part>
      <Part title="Writing" name="writing" open>
        <Switch on={round !== ""} label="Hide what others write" testId="private-toggle" onChange={(on) => session.setPrivate(on)} />
        <Switch on={nameless} label="Work without names" testId="nameless-toggle" onChange={(on) => session.setNameless(on)} />
      </Part>
      <Part title="Vote" name="vote" open>
        <VotePart session={session} editor={editor} />
      </Part>
      <Part title="View" name="view" open>
        <Switch on={session.leads} label="Bring everyone to my view" testId="lead-toggle" onChange={(on) => session.lead(on)} />
      </Part>
      <Part title="Poll or estimate" name="poll">
        <PollPart session={session} />
      </Part>
      <Part title="Who goes next" name="turns">
        <button type="button" className="text-button strong" data-testid="turns-start" onClick={() => session.drawTurns()}>{turns ? "Draw a new order" : "Draw an order by chance"}</button>
      </Part>
      <Part title="Groups" name="groups">
        <GroupPart session={session} editor={editor} />
      </Part>
      <Part title="Music" name="music">
        <div className="panel-row" role="group" aria-label="Music for everyone">
          {MUSIC_LABELS.map(([value, label]) => <button key={value} type="button" className="text-button" aria-pressed={music === value} data-testid={`music-${value || "none"}`} onClick={() => session.setMusic(value)}>{label}</button>)}
        </div>
      </Part>
    </div>
  );
}
