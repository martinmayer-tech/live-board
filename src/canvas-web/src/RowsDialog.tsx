import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardState } from "./board-state.ts";
import { itemsFromRows, namesColumns, type RowKind } from "./csv-items.ts";
import { unionOf } from "./geometry.ts";
import { Icon } from "./Icon.tsx";
import { FONT } from "./item-text.ts";
import { SvgItems } from "./SvgItems.tsx";

const KINDS: [RowKind, string][] = [["notes", "Sticky notes"], ["tasks", "Tasks"], ["table", "A table"]];
const MARGIN = 24;

/** Asks what the rows of a CSV file become, and shows it first (ADR-0152). */
export function RowsDialog({ editor }: { editor: BoardEditor }) {
  const { rows } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  return rows ? <Chooser key={rows.name} editor={editor} {...rows} /> : null;
}

function Chooser({ editor, name, rows }: NonNullable<BoardState["rows"]> & { editor: BoardEditor }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<RowKind>("notes");
  const [named, setNamed] = useState(() => rows.length > 1 && namesColumns(rows));
  useEffect(() => dialog.current?.showModal(), []);
  const made = useMemo(() => itemsFromRows(rows, kind, named && rows.length > 1), [rows, kind, named]);
  const items = "items" in made ? made.items : [];
  const box = unionOf(items);
  const close = () => editor.showRows(null);
  return (
    <dialog ref={dialog} className="gallery diagram" aria-label="Rows of a file" data-testid="rows-dialog" onClose={close}>
      <div className="gallery-body">
        <header>
          <h2>{name}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button>
        </header>
        <div className="panel-row" role="group" aria-label="What the rows become">
          {KINDS.map(([id, label]) => <button key={id} type="button" className="text-button" data-testid={`rows-${id}`} aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}
          {rows.length > 1 && <label className="rows-named"><input type="checkbox" data-testid="rows-named" checked={named} onChange={(e) => setNamed(e.target.checked)} /> The first row names the columns</label>}
        </div>
        <div className="diagram-preview rows-preview" data-testid="rows-preview">
          {box && (
            <svg viewBox={`${box.x - MARGIN} ${box.y - MARGIN} ${box.w + 2 * MARGIN} ${box.h + 2 * MARGIN}`} fontFamily={FONT} role="img" aria-label="What goes on the board"><SvgItems items={items} /></svg>
          )}
        </div>
        <footer>
          <p role="status" data-testid="rows-count">{"problem" in made ? `${made.problem}.` : kind === "table" ? `${rows.length} rows` : `${items.length} ${kind === "notes" ? "notes" : "tasks"}`}</p>
          <button
            type="button" className="text-button strong" data-testid="rows-add" disabled={items.length === 0} onClick={() => {
              close();
              editor.insertRows(items);
            }}
          >
            Add to the board
          </button>
        </footer>
      </div>
    </dialog>
  );
}
