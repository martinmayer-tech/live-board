import { MAX_TEXT_LENGTH } from "board-model";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { dayOf, effortText, type CardItem } from "./card-layout.ts";
import { Icon } from "./Icon.tsx";
import { PlanLanes } from "./PlanLanes.tsx";
import { PlanTable } from "./PlanTable.tsx";
import { PlanTimeline } from "./PlanTimeline.tsx";
import { GROUPS, NONE, PLAN_VIEWS, choicesOf, effortOf, filterTasks, planRows, tasksOf, titleOf, type GroupBy, type PlanFilter, type PlanView } from "./plan-view.ts";
import { TaskPanel } from "./TaskPanel.tsx";

/** What each view of the plan gets. */
export interface PlanProps {
  editor: BoardEditor;
  tasks: readonly CardItem[];
  /** The tasks that the panel beside the view changes. */
  chosen: ReadonlySet<string>;
  /** Chooses one task, or adds it to the choice. */
  onChoose: (task: CardItem, more: boolean) => void;
  readOnly: boolean;
  today: string;
}

const EVERYONE: PlanFilter = { words: "", person: "", tag: "" };

function Filters({ tasks, filter, onFilter }: { tasks: readonly CardItem[]; filter: PlanFilter; onFilter: (filter: PlanFilter) => void }) {
  const { people, tags } = useMemo(() => choicesOf(tasks), [tasks]);
  return (
    <>
      <input type="search" aria-label="Find tasks" placeholder="Find tasks" data-testid="plan-words" value={filter.words} onChange={(e) => onFilter({ ...filter, words: e.target.value })} />
      <select aria-label="Person" data-testid="plan-person" value={filter.person} onChange={(e) => onFilter({ ...filter, person: e.target.value })}>
        <option value="">Everyone</option>
        <option value={NONE}>Nobody</option>
        {people.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
      <select aria-label="Tag" data-testid="plan-tag" value={filter.tag} onChange={(e) => onFilter({ ...filter, tag: e.target.value })}>
        <option value="">All tags</option>
        <option value={NONE}>No tag</option>
        {tags.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
    </>
  );
}

/** The chosen tasks, to change them in place. */
function Chosen({ editor, tasks, onShow }: { editor: BoardEditor; tasks: readonly CardItem[]; onShow: () => void }) {
  const [only, more] = tasks;
  if (!only) return null;
  return (
    <aside className="plan-side" aria-label="The chosen tasks" data-testid="plan-side">
      <div className="panel-row">
        <h2>{more ? `${tasks.length} tasks` : "Task"}</h2>
        <button type="button" className="text-button" data-testid="plan-show" onClick={onShow}>Show on the board</button>
        <button type="button" className="icon-button" aria-label="Close the task" onClick={() => editor.select([])}><Icon name="close" size={16} /></button>
      </div>
      {!more && (
        <textarea
          key={`${only.id}:${only.text}`}
          aria-label="Words of the task"
          data-testid="plan-text"
          rows={3}
          maxLength={MAX_TEXT_LENGTH}
          defaultValue={only.text}
          disabled={only.locked}
          onBlur={(e) => e.target.value !== only.text && editor.changeTasks(new Map([[only.id, { text: e.target.value }]]))}
        />
      )}
      {tasks.every((task) => task.locked) ? <p>{more ? "These tasks are locked." : "This task is locked."}</p> : <TaskPanel key={tasks.map((task) => task.id).join()} editor={editor} items={tasks} />}
    </aside>
  );
}

function Plan({ editor, view, readOnly }: { editor: BoardEditor; view: PlanView; readOnly: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState(EVERYONE);
  const [by, setBy] = useState<GroupBy>("status");
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const { selected } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const all = useMemo(() => tasksOf(items), [items]);
  const asked = useDeferredValue(filter);
  const tasks = useMemo(() => filterTasks(all, asked), [all, asked]);
  const chosen = useMemo(() => new Set(selected.filter((item) => item.kind === "card").map((item) => item.id)), [selected]);
  useEffect(() => {
    dialog.current?.showModal();
    // The panel changes tasks alone, so other objects leave the selection.
    editor.select([]);
  }, [editor]);
  const close = () => {
    if (!dialog.current) return;
    dialog.current.close();
    editor.showPlan(null);
  };
  const show = (ids: readonly string[]) => {
    close();
    editor.showAll(ids);
  };
  const props: PlanProps = {
    editor, tasks, chosen, readOnly, today: dayOf(),
    onChoose: (task, more) => {
      if (readOnly) return show([task.id]);
      if (!more) return editor.select([task.id]);
      const next = new Set(chosen);
      if (!next.delete(task.id)) next.add(task.id);
      editor.select(next);
    },
  };
  const effort = effortOf(tasks);
  return (
    <dialog ref={dialog} className="gallery doc-window plan-window" aria-label="Plan" data-testid="plan-window" onCancel={(e) => {
      e.preventDefault();
      close();
    }} onClose={close} onKeyDown={(e) => {
      const field = (e.target as Element).tagName;
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || field === "INPUT" || field === "TEXTAREA") return;
      e.preventDefault();
      if (e.shiftKey) editor.redo();
      else editor.undo();
    }}>
      <header>
        <h1>Plan</h1>
        <span className="doc-count" role="status" data-testid="plan-count">{tasks.length === 1 ? "1 task" : `${tasks.length} tasks`}{effort > 0 && `, ${effortText(effort)}`}</span>
        <div className="panel-row" role="group" aria-label="View">
          {(Object.keys(PLAN_VIEWS) as PlanView[]).map((name) => (
            <button key={name} type="button" className="text-button" data-testid={`plan-${name}`} aria-pressed={view === name} onClick={() => editor.showPlan(name)}>{PLAN_VIEWS[name]}</button>
          ))}
        </div>
        <button type="button" className="icon-button" data-testid="plan-close" aria-label="Close" onClick={close}><Icon name="close" /></button>
      </header>
      <div className="plan-tools">
        <Filters tasks={all} filter={filter} onFilter={setFilter} />
        {view !== "table" && (
          <label>
            {view === "lanes" ? "Lanes by" : "Group by"}
            <select data-testid="plan-by" value={by} onChange={(e) => setBy(e.target.value as GroupBy)}>
              {(Object.keys(GROUPS) as GroupBy[]).map((name) => <option key={name} value={name}>{GROUPS[name]}</option>)}
            </select>
          </label>
        )}
        {view === "table" && !readOnly && (
          <button type="button" className="text-button" data-testid="plan-keep" disabled={tasks.length === 0} onClick={() => {
            close();
            editor.addTable(planRows(tasks));
          }}>Copy to a table on the board</button>
        )}
      </div>
      <div className="plan-body">
        {view === "lanes" && <PlanLanes {...props} by={by} />}
        {view === "table" && <PlanTable {...props} />}
        {view === "time" && <PlanTimeline {...props} by={by} items={items} />}
        {!readOnly && <Chosen editor={editor} tasks={all.filter((task) => chosen.has(task.id))} onShow={() => show([...chosen])} />}
      </div>
    </dialog>
  );
}

/** The words of a task on a button that chooses it. */
export function TaskButton({ task, chosen, onChoose, readOnly }: { task: CardItem } & Pick<PlanProps, "chosen" | "onChoose" | "readOnly">) {
  return (
    <button type="button" className="task-name" data-testid="plan-task" title={readOnly ? "Show on the board" : undefined} aria-pressed={readOnly ? undefined : chosen.has(task.id)} onClick={(e) => onChoose(task, e.ctrlKey || e.metaKey || e.shiftKey)}>
      {titleOf(task)}
    </button>
  );
}

/** Every task of the board in one view (ADR-0150). */
export function PlanWindow({ editor }: { editor: BoardEditor }) {
  const { plan, readOnly } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  return plan && <Plan editor={editor} view={plan} readOnly={readOnly} />;
}
