import { MAX_EFFORT, MAX_NAME_LENGTH, MAX_STEPS, MAX_STEP_LENGTH, STATUSES, clashes, joinSteps, stepsOf, taskLinks, visibleName, type BoardItem, type Step } from "board-model";
import { useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { STATUS_LOOK, type CardItem } from "./card-layout.ts";
import { Icon } from "./Icon.tsx";
import { tasksOf, titleOf } from "./plan-view.ts";
import { sharedValue } from "./style-fields.ts";
import { TagRow } from "./TagRow.tsx";

/** The steps of one task, to tick, write, and add (ADR-0150). */
function Steps({ editor, task }: { editor: BoardEditor; task: CardItem }) {
  const [words, setWords] = useState("");
  const steps = stepsOf(task.steps);
  const write = (next: readonly Step[]) => editor.setTask({ steps: joinSteps(next) });
  const change = (at: number, patch: Partial<Step>) => write(steps.map((step, i) => (i === at ? { ...step, ...patch } : step)));
  return (
    <fieldset className="task-steps">
      <legend>Steps</legend>
      {steps.map((step, i) => (
        <div key={`${i}:${step.text}`} className="panel-row">
          <input type="checkbox" data-testid="step-done" aria-label={`Done: ${step.text}`} checked={step.done} onChange={(e) => change(i, { done: e.target.checked })} />
          <input
            aria-label={`Step ${i + 1}`}
            data-testid="step"
            maxLength={MAX_STEP_LENGTH}
            defaultValue={step.text}
            onBlur={(e) => e.target.value.trim() !== step.text && change(i, { text: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          <button type="button" className="icon-button" aria-label={`Remove the step: ${step.text}`} onClick={() => write(steps.filter((_, at) => at !== i))}><Icon name="close" size={14} /></button>
        </div>
      ))}
      {steps.length < MAX_STEPS && (
        <form className="panel-row" onSubmit={(e) => {
          e.preventDefault();
          write([...steps, { text: words, done: false }]);
          setWords("");
        }}>
          <input aria-label="New step" placeholder="New step" data-testid="new-step" maxLength={MAX_STEP_LENGTH} value={words} onChange={(e) => setWords(e.target.value)} />
          <button type="submit" className="text-button" disabled={!words.trim()}>Add</button>
        </form>
      )}
    </fieldset>
  );
}

/** The tasks that the chosen ones wait for. */
function Waits({ editor, items, board }: { editor: BoardEditor; items: readonly CardItem[]; board: readonly BoardItem[] }) {
  const chosen = new Set(items.map((item) => item.id));
  const links = taskLinks(board).filter((link) => chosen.has(link.after.id));
  const others = tasksOf(board).filter((task) => !chosen.has(task.id) && !links.some((link) => link.before.id === task.id));
  return (
    <div className="task-waits">
      {links.map((link) => (
        <div key={link.line} className="panel-row" data-testid="waits">
          <span>Waits for {titleOf(link.before)}{clashes(link) && <strong className="late">, which ends later</strong>}</span>
          <button type="button" className="icon-button" aria-label={`Don't wait for ${titleOf(link.before)}`} onClick={() => editor.dropLink(link.line)}><Icon name="close" size={14} /></button>
        </div>
      ))}
      {others.length > 0 && (
        <select aria-label="Wait for another task" data-testid="wait-for" value="" onChange={(e) => editor.waitFor(e.target.value)}>
          <option value="">Wait for another task</option>
          {others.map((task) => <option key={task.id} value={task.id}>{titleOf(task).slice(0, 60)}</option>)}
        </select>
      )}
    </div>
  );
}

/** The status, the person, the days, and the rest of the plan of the chosen tasks (ADR-0136, ADR-0150). */
export function TaskPanel({ editor, items }: { editor: BoardEditor; items: readonly BoardItem[] }) {
  const board = useSyncExternalStore(editor.shown.subscribe, editor.shown.get).items;
  const [busy, setBusy] = useState(false);
  const cards = items.filter((item): item is CardItem => item.kind === "card");
  const status = sharedValue(items, "status");
  const text = (field: string) => (sharedValue(items, field) as string | undefined) ?? "";
  const [person, start, due] = [text("person"), text("start"), text("due")];
  const effort = sharedValue(items, "effort") as number | undefined;
  const names = [editor.writer, ...board.map((item) => (item.kind === "card" ? item.person : item.kind === "note" ? item.author : ""))];
  const known = [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const give = (name: string) => {
    const next = visibleName(name.trim());
    if (next !== person) editor.setTask({ person: next });
  };
  const size = (value: string) => {
    const next = Math.min(MAX_EFFORT, Math.max(0, Math.round(Number(value.replace(",", ".")) * 100) / 100));
    if (Number.isFinite(next) && next !== effort && (value.trim() || effort)) editor.setTask({ effort: next });
  };
  const [only] = cards;
  const one = cards.length === 1 ? only : undefined;
  return (
    <div className="note-panel task-panel">
      <div className="panel-row" role="group" aria-label="Status">
        {STATUSES.map((name) => (
          <button key={name} type="button" className="tag-button" data-testid={`status-${name}`} aria-pressed={status === name} onClick={() => editor.setTask({ status: name })}>
            <span className="status-dot" style={{ background: STATUS_LOOK[name].colour }} />
            {STATUS_LOOK[name].label}
          </button>
        ))}
      </div>
      <form
        className="panel-row"
        onSubmit={(e) => {
          e.preventDefault();
          give(new FormData(e.currentTarget).get("person") as string);
        }}
      >
        <label>
          Person
          <input key={person} name="person" list="task-people" autoComplete="off" data-testid="task-person" maxLength={MAX_NAME_LENGTH} defaultValue={person} onBlur={(e) => give(e.target.value)} />
        </label>
        <datalist id="task-people">{known.map((name) => <option key={name} value={name} />)}</datalist>
        {editor.writer && person !== editor.writer && <button type="button" className="text-button" data-testid="task-me" onClick={() => give(editor.writer)}>Me</button>}
      </form>
      <div className="panel-row">
        <label>
          First day
          <input type="date" data-testid="task-start" max="9999-12-31" value={start} onChange={(e) => editor.setTask({ start: e.target.value })} />
        </label>
      </div>
      <div className="panel-row">
        <label>
          Due
          <input type="date" data-testid="task-due" max="9999-12-31" value={due} onChange={(e) => editor.setTask({ due: e.target.value })} />
        </label>
        {(start || due) && <button type="button" className="text-button" onClick={() => editor.setTask({ start: "", due: "" })}>No day</button>}
      </div>
      <div className="panel-row">
        <label>
          Points
          <input key={effort ?? ""} inputMode="decimal" autoComplete="off" data-testid="task-effort" maxLength={6} defaultValue={effort || ""} onBlur={(e) => size(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        </label>
        {one && <button type="button" className="text-button" data-testid="task-estimate" onClick={() => setBusy(!editor.estimate(one))}>Estimate together</button>}
      </div>
      {busy && <p role="status">End the poll that runs now first.</p>}
      <TagRow editor={editor} items={cards} />
      {one && <Steps key={one.id} editor={editor} task={one} />}
      <Waits editor={editor} items={cards} board={board} />
    </div>
  );
}
