import { MAX_TAGS, MAX_TAG_LENGTH, tagsOf, type BoardItem } from "board-model";
import { useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";

type Tagged = Extract<BoardItem, { tags: string }>;
export const isTagged = (item: BoardItem): item is Tagged => "tags" in item;

/** The tags of the board, to put on the chosen notes and tasks or to take off (ADR-0135). */
export function TagRow({ editor, items }: { editor: BoardEditor; items: readonly BoardItem[] }) {
  const [tag, setTag] = useState("");
  const board = useSyncExternalStore(editor.shown.subscribe, editor.shown.get).items;
  const chosen = items.filter(isTagged);
  const known = [...new Set(board.filter(isTagged).flatMap((item) => tagsOf(item.tags)))].sort((a, b) => a.localeCompare(b));
  const full = chosen.some((item) => tagsOf(item.tags).length >= MAX_TAGS);
  const kind = chosen.every((item) => item.kind === "note") ? "note" : "task";
  return (
    <>
      <div className="panel-row" role="group" aria-label="Tags">
        {known.map((name) => {
          const on = chosen.every((item) => tagsOf(item.tags).includes(name));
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
        <input aria-label="New tag" placeholder={full ? `A ${kind} holds ${MAX_TAGS} tags` : "New tag"} data-testid="new-tag" maxLength={MAX_TAG_LENGTH} disabled={full} value={tag} onChange={(e) => setTag(e.target.value.replace(",", ""))} />
        <button type="submit" className="text-button" disabled={!tag.trim()}>Add</button>
      </form>
    </>
  );
}
