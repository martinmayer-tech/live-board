import { useMemo, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { findItems } from "./find-items.ts";
import { Icon } from "./Icon.tsx";

/** Finds words on the board, and shows one object after the other (ADR-0132). */
export function FindBar({ editor }: { editor: BoardEditor }) {
  const { panel } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  return panel === "find" ? <Finder editor={editor} /> : null;
}

function Finder({ editor }: { editor: BoardEditor }) {
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState("");
  const found = useMemo(() => findItems(items, query), [items, query]);
  const place = found.findIndex((item) => item.id === at);
  const go = (by: 1 | -1) => {
    const next = found[place < 0 ? (by > 0 ? 0 : found.length - 1) : (place + by + found.length) % found.length];
    if (!next) return;
    setAt(next.id);
    editor.show(next.id);
  };
  const count = found.length === 0 ? "Nothing found" : place < 0 ? `${found.length} found` : `${place + 1} of ${found.length}`;
  return (
    <div className="float-bar find-bar bar" role="search" aria-label="Find on the board" data-testid="find-bar" onKeyDown={(e) => e.key === "Escape" && editor.showPanel(null)}>
      <input
        type="search"
        // The person asked for this bar, so the next key belongs to it.
        autoFocus
        aria-label="Words to find"
        placeholder="Find on the board"
        data-testid="find-words"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt("");
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          go(e.shiftKey ? -1 : 1);
        }}
      />
      <span role="status" className="find-count" data-testid="find-count">{query.trim() ? count : ""}</span>
      <button type="button" className="icon-button" aria-label="Previous" title="Previous (Shift+Enter)" disabled={found.length === 0} onClick={() => go(-1)}>
        <Icon name="previous" />
      </button>
      <button type="button" className="icon-button" data-testid="find-next" aria-label="Next" title="Next (Enter)" disabled={found.length === 0} onClick={() => go(1)}>
        <Icon name="next" />
      </button>
      <button type="button" className="icon-button" aria-label="Close the search" title="Close (Escape)" onClick={() => editor.showPanel(null)}>
        <Icon name="close" />
      </button>
    </div>
  );
}
