import { linksIn, type BoardItem, type NoteItem } from "board-model";
import { useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { TagRow } from "./TagRow.tsx";

const isNote = (item: BoardItem): item is NoteItem => item.kind === "note";

/** The tags of the board, and the name on the chosen notes (ADR-0135). */
export function NotePanel({ editor, items }: { editor: BoardEditor; items: readonly BoardItem[] }) {
  const notes = items.filter(isNote);
  const names = [...new Set(notes.map((note) => note.author).filter(Boolean))];
  return (
    <div className="note-panel">
      <TagRow editor={editor} items={items} />
      {names.length > 0 && (
        <p>
          Written by {names.join(", ")}{" "}
          <button type="button" className="text-button" data-testid="unsign" onClick={() => editor.unsign()}>Remove the name</button>
        </p>
      )}
    </div>
  );
}

/** The web addresses in the text of an object. */
export const linksOf = (item: BoardItem | undefined) => (item && "text" in item ? linksIn(item.text) : []);

/** Opens an address from the text in a new tab, which learns nothing about the board. */
export function WebLinks({ item }: { item: BoardItem | undefined }) {
  return (
    <div className="link-list" role="group" aria-label="Links in the text">
      {linksOf(item).map(({ href, name }) => (
        <a key={href} href={href} target="_blank" rel="noopener noreferrer" data-testid="web-link" title={href}>
          {name === href ? href : `${name} (${new URL(href).host})`}
        </a>
      ))}
    </div>
  );
}

/** What a person who only views the board gets for a chosen object. */
export function ViewerLinks({ editor }: { editor: BoardEditor }) {
  const { selected } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const [item, more] = selected;
  if (more || linksOf(item).length === 0) return null;
  return <div className="float-bar viewer-links bar"><WebLinks item={item} /></div>;
}
