import { MAX_CHOICE_LENGTH, MAX_OWN_WORDS, effortFrom, rangeOf, type Poll, type PollResult } from "board-model";
import { useState } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { effortText } from "./card-layout.ts";
import type { BoardSession } from "./board-session.ts";

const round = (value: number): string => String(Math.round(value * 10) / 10);
export const peopleText = (people: number): string => (people === 1 ? "1 person answered" : `${people} people answered`);

function Choices({ poll, mine, session }: { poll: Poll; mine: readonly string[]; session: BoardSession }) {
  const pick = (choice: string) => {
    const had = mine.includes(choice);
    if (poll.kind === "one") session.answer(had ? [] : [choice]);
    else session.answer(had ? mine.filter((each) => each !== choice) : [...mine, choice]);
  };
  return (
    <div className="poll-choices" role="group" aria-label={poll.kind === "one" ? "Pick one answer" : "Pick any answers"}>
      {poll.choices.map((choice) => <button key={choice} type="button" className="text-button" aria-pressed={mine.includes(choice)} onClick={() => pick(choice)}>{choice}</button>)}
    </div>
  );
}

function OwnWords({ mine, session }: { mine: readonly string[]; session: BoardSession }) {
  const [words, setWords] = useState("");
  const left = MAX_OWN_WORDS - mine.length;
  const add = () => {
    session.answer([...mine, words]);
    setWords("");
  };
  return (
    <>
      {mine.length > 0 && (
        <div className="poll-choices" role="group" aria-label="Your answers">
          {mine.map((each) => <button key={each} type="button" className="text-button" aria-label={`Take back ${each}`} title="Take this back" onClick={() => session.answer(mine.filter((other) => other !== each))}>{each} ×</button>)}
        </div>
      )}
      {left > 0 && (
        <form className="panel-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input type="text" aria-label="Your answer" placeholder={left === 1 ? "One more answer" : `Up to ${left} answers`} maxLength={MAX_CHOICE_LENGTH} data-testid="poll-words" value={words} onChange={(e) => setWords(e.target.value)} />
          <button type="submit" className="text-button strong" disabled={!words.trim()}>Add</button>
        </form>
      )}
    </>
  );
}

/** The biggest words say what most people wrote. */
const sizeOf = (count: number, most: number): number => 14 + Math.round(18 * (most === 1 ? 0 : (count - 1) / (most - 1)));

function Result({ poll, result: { counts, people } }: { poll: Poll; result: PollResult }) {
  const most = Math.max(1, ...counts.map(([, count]) => count));
  const range = rangeOf(counts);
  if (people === 0) return <p>Nobody answered.</p>;
  if (poll.kind === "words") {
    return (
      <ul className="poll-cloud" data-testid="poll-result">
        {counts.map(([words, count]) => <li key={words} style={{ fontSize: sizeOf(count, most) }} title={`${count}`}>{words}{count > 1 && <span className="visually-hidden"> {count} times</span>}</li>)}
      </ul>
    );
  }
  return (
    <>
      <ul className="poll-bars" data-testid="poll-result">
        {counts.map(([words, count]) => (
          <li key={words}>
            <span>{words}</span>
            <span className="poll-bar" aria-hidden="true"><span style={{ width: `${(count / most) * 100}%` }} /></span>
            <strong>{count}</strong>
          </li>
        ))}
      </ul>
      {range && <p data-testid="poll-range">{range.low === range.high ? `Everyone who gave a number said ${round(range.low)}.` : `The average is ${round(range.average)}, from ${round(range.low)} to ${round(range.high)}.`}</p>}
    </>
  );
}

/** The question to everyone, then its result (ADR-0145). */
export function PollCard({ session, editor, readOnly }: { session: BoardSession; editor: BoardEditor; readOnly: boolean }) {
  const { poll, result } = session.state.get();
  if (!poll) return null;
  const task = editor.shown.get().items.find((item) => item.id === poll.item);
  const effort = effortFrom(result.counts);
  const keep = () => editor.addTable([[poll.question, "Answers"], ...result.counts.map(([words, count]) => [words, String(count)])]);
  return (
    <details className="bar poll-card" open data-testid="poll">
      <summary>{poll.question}</summary>
      {poll.open ? (
        <>
          {!readOnly && (poll.kind === "words" ? <OwnWords mine={result.mine} session={session} /> : <Choices poll={poll} mine={result.mine} session={session} />)}
          <p role="status" data-testid="poll-count">{peopleText(result.people)}. {readOnly ? "" : "Others see the answers once the poll ends."}</p>
          {!readOnly && <button type="button" className="text-button strong" data-testid="poll-end" onClick={() => session.endPoll()}>End the poll, and show the answers</button>}
        </>
      ) : (
        <>
          <Result poll={poll} result={result} />
          {!readOnly && (
            <div className="panel-row">
              {task?.kind === "card" && effort !== undefined && (
                <button type="button" className="text-button strong" data-testid="poll-effort" disabled={task.effort === effort || task.locked} onClick={() => editor.changeTasks(new Map([[task.id, { effort }]]))}>
                  {task.effort === effort ? `The task has ${effortText(effort)}` : `Give the task ${effortText(effort)}`}
                </button>
              )}
              {result.people > 0 && <button type="button" className="text-button strong" data-testid="poll-keep" onClick={keep}>Put it on the board</button>}
              <button type="button" className="text-button" data-testid="poll-clear" onClick={() => session.clearPoll()}>Clear the poll</button>
            </div>
          )}
        </>
      )}
    </details>
  );
}
