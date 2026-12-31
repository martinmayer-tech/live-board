import { MAX_NAME_LENGTH, STATUSES, visibleName, type BoardItem } from "board-model";
import { useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { STATUS_LOOK } from "./card-layout.ts";
import { sharedValue } from "./style-fields.ts";

/** The status, the person, and the day of the chosen tasks (ADR-0136). */
export function TaskPanel({ editor, items }: { editor: BoardEditor; items: readonly BoardItem[] }) {
  const board = useSyncExternalStore(editor.shown.subscribe, editor.shown.get).items;
  const status = sharedValue(items, "status");
  const person = (sharedValue(items, "person") as string | undefined) ?? "";
  const due = (sharedValue(items, "due") as string | undefined) ?? "";
  const names = [editor.writer, ...board.map((item) => (item.kind === "card" ? item.person : item.kind === "note" ? item.author : ""))];
  const known = [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const give = (name: string) => {
    const next = visibleName(name.trim());
    if (next !== person) editor.setTask({ person: next });
  };
  return (
    <div className="note-panel">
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
          Due
          <input type="date" data-testid="task-due" max="9999-12-31" value={due} onChange={(e) => editor.setTask({ due: e.target.value })} />
        </label>
        {due && <button type="button" className="text-button" onClick={() => editor.setTask({ due: "" })}>No day</button>}
      </div>
    </div>
  );
}
