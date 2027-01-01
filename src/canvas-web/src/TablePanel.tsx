import { type BoardItem } from "board-model";
import { useSyncExternalStore } from "react";
import type { BoardEditor, TableChange } from "./board-editor.ts";
import { measureText } from "./item-text.ts";
import { tableLayout } from "./table-layout.ts";

const CHANGES: readonly (readonly [string, readonly (readonly [TableChange, string])[]])[] = [
  ["Row", [["rowAbove", "Add above"], ["rowBelow", "Add below"], ["deleteRow", "Delete"]]],
  ["Column", [["columnLeft", "Add left"], ["columnRight", "Add right"], ["deleteColumn", "Delete"]]],
];

/** The rows and columns of the chosen table. The buttons act on the chosen cell (ADR-0136). */
export function TablePanel({ editor, item }: { editor: BoardEditor; item: BoardItem | undefined }) {
  const { cell } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  if (item?.kind !== "table") return null;
  const { rows } = tableLayout(item, measureText);
  const count = { Row: rows.length, Column: (rows[0] as string[]).length } as Record<string, number>;
  const at: Record<string, number | undefined> = { Row: cell?.row, Column: cell?.column };
  return (
    <div className="note-panel table-panel">
      {CHANGES.map(([name, changes]) => (
        <div key={name} className="panel-row" role="group" aria-label={name}>
          <span className="panel-name">{name} {(at[name] ?? (count[name] as number) - 1) + 1} of {count[name]}</span>
          {changes.map(([change, label]) => (
            <button key={change} type="button" className="text-button" data-testid={change} disabled={label === "Delete" && count[name] === 1} onClick={() => editor.changeTable(change)}>{label}</button>
          ))}
        </div>
      ))}
      <div className="panel-row" role="group" aria-label="Look">
        <button type="button" className="text-button" data-testid="narrower" onClick={() => editor.widenColumn(-1)}>Narrower</button>
        <button type="button" className="text-button" data-testid="wider" onClick={() => editor.widenColumn(1)}>Wider</button>
        <button type="button" className="text-button" data-testid="table-head" aria-pressed={item.header} onClick={() => editor.style({ header: !item.header })}>Head row</button>
      </div>
    </div>
  );
}
