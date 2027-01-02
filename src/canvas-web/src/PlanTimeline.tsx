import { clashes, daysOf, taskLinks, type BoardItem } from "board-model";
import { useEffect, useRef, useState, type PointerEvent as Press } from "react";
import { STATUS_LOOK, type CardItem } from "./card-layout.ts";
import { SCALES, barText, dayAt, dayNumber, movedDays, ticksOf, timeRange, type Grip, type Scale } from "./plan-time.ts";
import { lanesOf, titleOf, type GroupBy } from "./plan-view.ts";
import { TaskButton, type PlanProps } from "./PlanWindow.tsx";

const ROW = 34;
const HEAD = 44;
const SCALE_names: Readonly<Record<Scale, string>> = { day: "Days", week: "Weeks", month: "Months" };

interface Drag {
  id: string;
  grip: Grip;
  x: number;
  days: number;
}
type Row = { name: string } | { task: CardItem };

/** An arrow from the end of one bar to the start of another. */
function arrowPath(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const turn = to.x - 8 >= from.x + 8 ? `H${to.x - 8}V${to.y}` : `H${from.x + 8}V${to.y + (to.y > from.y ? -ROW / 2 : ROW / 2)}H${to.x - 8}V${to.y}`;
  return `M${from.x} ${from.y}${turn}H${to.x}M${to.x - 5} ${to.y - 4}L${to.x} ${to.y}L${to.x - 5} ${to.y + 4}`;
}

/** The tasks as bars over days. A drag or the arrow keys move them (ADR-0150). */
export function PlanTimeline({ editor, tasks, chosen, onChoose, readOnly, today, by, items }: PlanProps & { by: GroupBy; items: readonly BoardItem[] }) {
  const [scale, setScale] = useState<Scale>("week");
  const [drag, setDrag] = useState<Drag | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // The names leave room for the days on a phone.
  const names = window.innerWidth < 760 ? 120 : 220;
  const day = SCALES[scale];
  const now = tasks.map((task) => (drag?.id === task.id ? { ...task, ...movedDays(task, drag.grip, drag.days) } : task));
  // True after a drag, whose click must not choose the task.
  const dragged = useRef(false);
  // The rows and the days rest during a drag, so the bar stays under the pointer.
  const range = timeRange(tasks, today);
  const { shown, rest } = range;
  const { months, marks } = ticksOf(range, scale);
  const left = (at: number) => (at - range.from) * day;
  const rows: Row[] = lanesOf(shown, by).filter((lane) => lane.tasks.length > 0).flatMap((lane): Row[] => [{ name: lane.name }, ...shown.filter((task) => lane.tasks.includes(task)).map((task) => ({ task }))]);
  const width = left(range.to);
  const links = taskLinks(items.map((item) => now.find((task) => task.id === item.id) ?? item));
  const clashing = new Map(links.filter(clashes).map((link) => [link.after.id, titleOf(link.before)]));
  const bars = new Map(rows.flatMap((row, i) => {
    if (!("task" in row)) return [];
    const task = now.find(({ id }) => id === row.task.id);
    const days = task && daysOf(task);
    return days ? [[row.task.id, { x: left(dayNumber(days.from)), end: left(dayNumber(days.to) + 1), y: HEAD + i * ROW + ROW / 2 }] as const] : [];
  }));

  const first = left(dayNumber(today));
  useEffect(() => {
    // Today stands near the left edge, with a week before it.
    if (box.current) box.current.scrollLeft = first - 7 * day;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Only a new scale moves the view.
  }, [scale]);

  const press = (task: CardItem, grip: Grip) => (e: Press) => {
    if (readOnly || task.locked || e.button !== 0) return;
    e.stopPropagation();
    dragged.current = false;
    (e.currentTarget).setPointerCapture(e.pointerId);
    setDrag({ id: task.id, grip, x: e.clientX, days: 0 });
  };
  const moves = {
    onPointerMove: (e: Press) => drag && setDrag({ ...drag, days: Math.round((e.clientX - drag.x) / day) }),
    onPointerUp: () => {
      const task = drag && tasks.find(({ id }) => id === drag.id);
      if (!task || drag.days === 0) return setDrag(null);
      dragged.current = true;
      editor.changeTasks(new Map([[task.id, movedDays(task, drag.grip, drag.days)]]));
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
  };
  const nudge = (task: CardItem, key: string, far: boolean): boolean => {
    const by = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
    if (!by || readOnly) return false;
    editor.changeTasks(new Map([[task.id, movedDays(task, far ? "end" : "move", by)]]));
    return true;
  };
  return (
    <div className="plan-time">
      <div className="panel-row" role="group" aria-label="Scale">
        {(Object.keys(SCALES) as Scale[]).map((name) => <button key={name} type="button" className="text-button" data-testid={`scale-${name}`} aria-pressed={scale === name} onClick={() => setScale(name)}>{SCALE_names[name]}</button>)}
      </div>
      <div className="time-box" ref={box} tabIndex={0} role="region" aria-label="Timeline" data-testid="plan-timeline">
        <div className="time-page" style={{ width: names + width, height: HEAD + rows.length * ROW + 12 }}>
          <div className="time-head" aria-hidden="true">
            <span className="time-corner" style={{ width: names }} />
            {months.map(({ at, days, text }) => <span key={at} className="time-month" style={{ left: names + left(at), width: days * day }}>{days * day > 50 && text}</span>)}
            {marks.map(({ at, days, text }) => <span key={at} className="time-mark" style={{ left: names + left(at), width: days * day }}>{text}</span>)}
          </div>
          <span className="time-today" aria-hidden="true" style={{ left: names + first + day / 2 }} />
          <svg className="time-links" aria-hidden="true" width={width} height={HEAD + rows.length * ROW} style={{ left: names }}>
            {links.map((link) => {
              const [from, to] = [bars.get(link.before.id), bars.get(link.after.id)];
              return from && to && <path key={link.line} className={clashes(link) ? "clash" : undefined} d={arrowPath({ x: from.end, y: from.y }, { x: to.x, y: to.y })} />;
            })}
          </svg>
          {rows.map((row, i) => {
            const top = HEAD + i * ROW;
            if (!("task" in row)) return <div key={`lane-${row.name}`} className="time-row" style={{ top }}><h2 className="time-name" style={{ width: names }}>{row.name}</h2></div>;
            const { task } = row;
            const bar = bars.get(task.id) ?? { x: 0, end: 0 };
            const clash = clashing.get(task.id);
            const words = `${titleOf(task)}, ${barText(now.find(({ id }) => id === task.id) ?? task, today)}${clash ? `. Starts before the end of ${clash}` : ""}`;
            return (
              <div key={task.id} className="time-row" style={{ top }}>
                <div className="time-name" style={{ width: names }}><TaskButton task={task} chosen={chosen} onChoose={onChoose} readOnly={readOnly} /></div>
                <div
                  className={["time-bar", clash && "clash", drag?.id === task.id && "drag", chosen.has(task.id) && "on"].filter(Boolean).join(" ")}
                  style={{ left: names + bar.x, width: Math.max(8, bar.end - bar.x), background: STATUS_LOOK[task.status].colour }}
                  role="button"
                  tabIndex={0}
                  aria-label={words}
                  title={words}
                  data-testid="plan-bar"
                  onPointerDown={press(task, "move")}
                  {...moves}
                  onClick={(e) => {
                    if (!dragged.current) onChoose(task, e.ctrlKey || e.metaKey || e.shiftKey);
                    dragged.current = false;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") onChoose(task, false);
                    else if (!nudge(task, e.key, e.shiftKey)) return;
                    e.preventDefault();
                  }}
                >
                  {!readOnly && !task.locked && (["start", "end"] as const).map((grip) => <span key={grip} className={`time-grip ${grip}`} data-testid={`grip-${grip}`} onPointerDown={press(task, grip)} {...moves} />)}
                  {clash && <span aria-hidden="true">!</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {rest.length > 0 && (
        <section className="time-rest" aria-label="Tasks without a day here" data-testid="plan-rest">
          <h2>{rest.length === 1 ? "1 task without a day here" : `${rest.length} tasks without a day here`}</h2>
          <ul>
            {rest.map((task) => (
              <li key={task.id}>
                <TaskButton task={task} chosen={chosen} onChoose={onChoose} readOnly={readOnly} />
                {!readOnly && !task.locked && <button type="button" className="text-button" data-testid="plan-today" aria-label={`Plan for today: ${titleOf(task)}`} onClick={() => editor.changeTasks(new Map([[task.id, { start: today, due: dayAt(dayNumber(today) + 1) }]]))}>Plan for today</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
