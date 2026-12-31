import { MAX_TAGS, MAX_TAG_LENGTH, linksIn, tagsOf, type BoardItem, type NoteItem } from "board-model";
import { useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";

const isNote = (item: BoardItem): item is NoteItem => item.kind === "note";

/** The tags of the board, and the name on the chosen notes (ADR-0135). */
export function NotePanel({ editor, items }: { editor: BoardEditor; items: readonly BoardItem[] }) {
  const [tag, setTag] = useState("");
  const board = useSyncExternalStore(editor.shown.subscribe, editor.shown.get).items;
  const notes = items.filter(isNote);
  const known = [...new Set(board.filter(isNote).flatMap((note) => tagsOf(note.tags)))].sort((a, b) => a.localeCompare(b));
  const full = notes.some((note) => tagsOf(note.tags).length >= MAX_TAGS);
  const names = [...new Set(notes.map((note) => note.author).filter(Boolean))];
  return (
    <div className="note-panel">
      <div className="panel-row" role="group" aria-label="Tags">
        {known.map((name) => {
          const on = notes.every((note) => tagsOf(note.tags).includes(name));
          return (
            <button key={name} type="button" className="tag-button" data-testid="tag" aria-pressed={on} disabled={!on && full} onClick={() => editor.tag(name, !on)}>
              {name}
            </button>
          );
        })}
      </div>
      <form
        className="panel-row"
        onSubmit={(e) => {
          e.preventDefault();
          editor.tag(tag, true);
          setTag("");
        }}
      >
        <input aria-label="New tag" placeholder={full ? `A note holds ${MAX_TAGS} tags` : "New tag"} data-testid="new-tag" maxLength={MAX_TAG_LENGTH} disabled={full} value={tag} onChange={(e) => setTag(e.target.value.replace(",", ""))} />
        <button type="submit" className="text-button" disabled={!tag.trim()}>Add</button>
      </form>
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
