import { tagsOf, type Status } from "board-model";
import { useState } from "react";
import { STATUS_LOOK, effortText, isLate, spanText, stepsText, type CardItem } from "./card-layout.ts";
import { laneChange, lanesOf, titleOf, type GroupBy, type Lane } from "./plan-view.ts";
import { TaskButton, type PlanProps } from "./PlanWindow.tsx";

const KIND = "application/x-task";

/** The facts of a task in small letters: its days, its person, its effort, its steps, and its tags. */
export function TaskFacts({ task, today, by }: { task: CardItem; today: string; by?: GroupBy }) {
  const late = isLate(task, today);
  return (
    <p className="task-facts">
      {by !== "status" && <span><span className="status-dot" style={{ background: STATUS_LOOK[task.status].colour }} /> {STATUS_LOOK[task.status].label}</span>}
      {(task.start || task.due) && <span className={late ? "late" : undefined}>{spanText(task, today)}{late && ", late"}</span>}
      {task.person && by !== "person" && <span>{task.person}</span>}
      {task.effort > 0 && <span>{effortText(task.effort)}</span>}
      {task.steps && <span>{stepsText(task.steps)}</span>}
      {tagsOf(task.tags).map((tag) => <span key={tag} className="task-tag">{tag}</span>)}
    </p>
  );
}

function NewTask({ name, onAdd }: { name: string; onAdd: (text: string) => void }) {
  const [words, setWords] = useState("");
  return (
    <form className="panel-row" onSubmit={(e) => {
      e.preventDefault();
      if (words.trim()) onAdd(words.trim());
      setWords("");
    }}>
      <input aria-label={`New task in ${name}`} placeholder="New task" data-testid="plan-new" maxLength={200} value={words} onChange={(e) => setWords(e.target.value)} />
      <button type="submit" className="text-button" disabled={!words.trim()}>Add</button>
    </form>
  );
}

/** The tasks in lanes. A drag moves a task, and so does the menu on it (ADR-0150). */
export function PlanLanes({ editor, tasks, chosen, onChoose, readOnly, today, by }: PlanProps & { by: GroupBy }) {
  const [over, setOver] = useState<string | null>(null);
  const lanes = lanesOf(tasks, by);
  const move = (ids: readonly string[], lane: string) => {
    const moved = tasks.filter((task) => ids.includes(task.id) && !lanes.find(({ key }) => key === lane)?.tasks.includes(task));
    editor.changeTasks(new Map(moved.map((task) => [task.id, laneChange(task, by, lane)])));
  };
  const add = (lane: Lane, text: string) => editor.addTask(text, by === "tag" ? { tags: lane.key } : { [by]: lane.key }, lane.tasks.map((task) => task.id));
  return (
    <div className="plan-lanes" data-testid="plan-lanes" tabIndex={0} role="region" aria-label="Lanes">
      {lanes.map((lane) => (
        <section
          key={lane.key}
          className={over === lane.key ? "lane over" : "lane"}
          aria-label={lane.name}
          data-testid="lane"
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(KIND)) return;
            e.preventDefault();
            setOver(lane.key);
          }}
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(null);
            move(e.dataTransfer.getData(KIND).split(","), lane.key);
          }}
        >
          <h2>
            {by === "status" && <span className="status-dot" style={{ background: STATUS_LOOK[lane.key as Status].colour }} />}
            {lane.name} <span className="doc-count">{lane.tasks.length}{lane.effort > 0 && `, ${effortText(lane.effort)}`}</span>
          </h2>
          <ul>
            {lane.tasks.map((task) => (
              <li
                key={task.id}
                className={chosen.has(task.id) ? "lane-task on" : "lane-task"}
                draggable={!readOnly && !task.locked}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData(KIND, chosen.has(task.id) ? [...chosen].join(",") : task.id);
                }}
              >
                <TaskButton task={task} chosen={chosen} onChoose={onChoose} readOnly={readOnly} />
                <TaskFacts task={task} today={today} by={by} />
                {!readOnly && !task.locked && (
                  <select aria-label={`Move ${titleOf(task)}`} data-testid="lane-move" value={lane.key} onChange={(e) => move([task.id], e.target.value)}>
                    {lanes.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
                  </select>
                )}
              </li>
            ))}
          </ul>
          {!readOnly && <NewTask name={lane.name} onAdd={(text) => add(lane, text)} />}
        </section>
      ))}
    </div>
  );
}
