import { tagsOf } from "board-model";
import { useState } from "react";
import { STATUS_LOOK, dayText, isLate, stepsText } from "./card-layout.ts";
import { COLUMNS, sortTasks, titleOf, type Column } from "./plan-view.ts";
import { TaskButton, type PlanProps } from "./PlanWindow.tsx";

/** The tasks as rows. A press on a head sorts them, and the boxes choose several tasks (ADR-0150). */
export function PlanTable({ editor, tasks, chosen, onChoose, readOnly, today }: PlanProps) {
  const [{ column, down }, setOrder] = useState<{ column: Column; down: boolean }>({ column: "due", down: false });
  const rows = sortTasks(tasks, column, down);
  const all = rows.length > 0 && rows.every((task) => chosen.has(task.id));
  const day = (value: string) => value && dayText(value, today);
  return (
    <div className="plan-table" data-testid="plan-table" tabIndex={0} role="region" aria-label="Table">
      <table>
        <thead>
          <tr>
            {!readOnly && <th><input type="checkbox" aria-label="Choose all tasks" data-testid="plan-all" checked={all} onChange={() => editor.select(all ? [] : rows.map((task) => task.id))} /></th>}
            {(Object.keys(COLUMNS) as Column[]).map((name) => (
              <th key={name} aria-sort={name !== column ? "none" : down ? "descending" : "ascending"}>
                <button type="button" data-testid={`sort-${name}`} onClick={() => setOrder({ column: name, down: name === column && !down })}>{COLUMNS[name]}{name === column && <span aria-hidden="true">{down ? " ↓" : " ↑"}</span>}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((task) => (
            <tr key={task.id} className={chosen.has(task.id) ? "on" : undefined} data-testid="plan-row">
              {!readOnly && <td><input type="checkbox" aria-label={`Choose ${titleOf(task)}`} checked={chosen.has(task.id)} onChange={() => onChoose(task, true)} /></td>}
              <td><TaskButton task={task} chosen={chosen} onChoose={onChoose} readOnly={readOnly} /></td>
              <td><span className="status-dot" style={{ background: STATUS_LOOK[task.status].colour }} /> {STATUS_LOOK[task.status].label}</td>
              <td>{task.person}</td>
              <td>{day(task.start)}</td>
              <td className={isLate(task, today) ? "late" : undefined}>{day(task.due)}{isLate(task, today) && ", late"}</td>
              <td className="number">{task.effort > 0 && task.effort}</td>
              <td>{tagsOf(task.tags).join(", ")}</td>
              <td>{stepsText(task.steps)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p>No task fits the filter.</p>}
    </div>
  );
}
