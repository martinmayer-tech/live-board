import { MAX_TITLE_LENGTH, META_ROOT, readTitle, setTitle } from "board-model";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import type * as Y from "yjs";
import { Icon } from "./Icon.tsx";

/** The way home, and the name of the board, which everyone but a viewer can change. `children` follow the name. */
export function BoardTitle({ doc, readOnly, onTitle, children }: { doc: Y.Doc; readOnly: boolean; onTitle: ((title: string) => void) | undefined; children?: ReactNode }) {
  const subscribe = useCallback((listener: () => void) => {
    const meta = doc.getMap(META_ROOT);
    meta.observe(listener);
    return () => meta.unobserve(listener);
  }, [doc]);
  const title = useSyncExternalStore(subscribe, () => readTitle(doc));
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => {
    document.title = title ? `${title} - Live Board` : "Live Board";
    onTitle?.(title);
    return () => void (document.title = "Live Board");
  }, [title, onTitle]);
  const finish = () => {
    if (draft !== null) setTitle(doc, draft);
    setDraft(null);
  };
  return (
    <div className="bar board-title">
      <a href="#" className="icon-button" data-testid="home-link" aria-label="All boards" title="All boards">
        <Icon name="home" />
      </a>
      {readOnly ? (
        <strong data-testid="board-title">{title || "Untitled board"}</strong>
      ) : (
        <input
          data-testid="board-title" aria-label="Board name" placeholder="Untitled board" maxLength={MAX_TITLE_LENGTH} value={draft ?? title}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) finish();
            if (e.key === "Escape") setDraft(null);
          }}
        />
      )}
      {children}
    </div>
  );
}
