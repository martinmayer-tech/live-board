import { MAX_LANES, MAX_LANE_NAME, joinLanes, joinShares, laneNames, lanesOf, type ItemPatch } from "board-model";
import { Icon } from "./Icon.tsx";
import type { FrameItem } from "./item-shape.ts";

const GROW = 1.25;

/** The lanes of a frame: their names, their sizes, and the way that they run (ADR-0151). */
export function LanesPanel({ frame, onChange }: { frame: FrameItem; onChange: (patch: ItemPatch) => void }) {
  const names = laneNames(frame.lanes);
  const sizes = lanesOf(frame).map(({ w, h }) => (frame.laneWay === "rows" ? h : w));
  const keep = (next: readonly string[], nextSizes: readonly number[]) => onChange({ lanes: joinLanes(next), laneSizes: next.length ? joinShares(nextSizes) : "" });
  const resize = (at: number, by: number) => keep(names, sizes.map((size, i) => (i === at ? size * by : size)));
  const average = sizes.length ? sizes.reduce((sum, size) => sum + size, 0) / sizes.length : 1;
  return (
    <div className="lanes-panel scroll-panel">
      {names.length > 0 && (
        <div className="panel-row" role="group" aria-label="Lanes run">
          <button type="button" className="text-button" aria-pressed={frame.laneWay === "rows"} onClick={() => onChange({ laneWay: "rows" })}>Across</button>
          <button type="button" className="text-button" data-testid="lanes-down" aria-pressed={frame.laneWay === "columns"} onClick={() => onChange({ laneWay: "columns" })}>Down</button>
        </div>
      )}
      <ol>
        {names.map((name, i) => (
          <li key={`${i} ${name}`} className="panel-row">
            <input
              type="text" aria-label={`Name of lane ${i + 1}`} data-testid="lane-name" maxLength={MAX_LANE_NAME} defaultValue={name.trim()}
              onBlur={(e) => e.target.value.trim() !== name.trim() && keep(names.map((other, at) => (at === i ? e.target.value : other)), sizes)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            <button type="button" className="icon-button" aria-label={`Make lane ${i + 1} smaller`} title="Smaller" disabled={names.length < 2} onClick={() => resize(i, 1 / GROW)}><Icon name="minus" size={16} /></button>
            <button type="button" className="icon-button" aria-label={`Make lane ${i + 1} larger`} title="Larger" disabled={names.length < 2} onClick={() => resize(i, GROW)}><Icon name="plus" size={16} /></button>
            <button type="button" className="icon-button" aria-label={`Remove lane ${i + 1}`} title="Remove" onClick={() => keep(names.filter((_, at) => at !== i), sizes.filter((_, at) => at !== i))}><Icon name="close" size={16} /></button>
          </li>
        ))}
      </ol>
      <button type="button" className="text-button" data-testid="lane-add" disabled={names.length >= MAX_LANES} onClick={() => keep([...names, `Lane ${names.length + 1}`], [...sizes, average])}>Add a lane</button>
    </div>
  );
}
