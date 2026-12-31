import { MAX_NAME_LENGTH } from "board-model";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { boardFile, drawingOf } from "./board-export.ts";
import type { BoardPictures } from "./board-pictures.ts";
import type { BoardView } from "./board-view.ts";
import { byDay, timeOf, type BoardVersions, type Version } from "./board-versions.ts";
import { Icon } from "./Icon.tsx";


export interface VersionHistoryProps {
  versions: BoardVersions;
  editor: BoardEditor;
  pictures: BoardPictures;
  readOnly: boolean;
  onClose: () => void;
  /** Opens a new board with the contents of a board file. */
  onCopy: (file: string) => void;
}

function NameForm({ label, action, start = "", busy, onSave }: { label: string; action: string; start?: string; busy: boolean; onSave: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState(start);
  return (
    <form
      className="name-form"
      aria-label={label}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) void onSave(name).then((saved) => saved && setName(""));
      }}
    >
      <input aria-label={label} placeholder={label} maxLength={MAX_NAME_LENGTH} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="text-button strong" disabled={busy || !name.trim()}>{action}</button>
    </form>
  );
}

function VersionRow({ version, versions, readOnly }: { version: Version; versions: BoardVersions; readOnly: boolean }) {
  const { chosen, busy } = versions.state.get();
  const [naming, setNaming] = useState(false);
  const isChosen = version.id === chosen;
  return (
    <li>
      <button type="button" className="version" data-testid="version" aria-current={isChosen} onClick={() => void versions.open(version.id)}>
        <strong>{version.name || timeOf(version)}</strong>
        <span>{version.name ? `${timeOf(version)}, ${version.author}` : version.author ? `Kept for ${version.author}` : "Kept by itself"}</span>
      </button>
      {isChosen && !readOnly && (
        <div className="panel-row">
          <button type="button" className="text-button" aria-expanded={naming} onClick={() => setNaming(!naming)}>{version.name ? "Rename" : "Name it"}</button>
          {version.canDelete && <button type="button" className="text-button" disabled={busy} onClick={() => void versions.remove(version.id)}>Delete</button>}
        </div>
      )}
      {isChosen && naming && !readOnly && (
        <NameForm
          label="Name of this version" action="Save" start={version.name} busy={busy}
          onSave={async (name) => {
            const saved = await versions.rename(version.id, name);
            if (saved) setNaming(false);
            return saved;
          }}
        />
      )}
    </li>
  );
}

/** Draws the chosen version on a board of its own, which nobody can change. */
function Stage({ versions, pictures }: Pick<VersionHistoryProps, "versions" | "pictures">) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const [at, over] = [host.current, overlay.current];
    if (!at || !over) return;
    let view: BoardView | undefined;
    let closed = false;
    let fitted = false;
    const fit = () => {
      if (fitted || !view || !versions.state.get().ready) return;
      fitted = true;
      view.editor.zoomFit();
    };
    const draw = () => view?.setPictures(pictures.bitmapOf);
    const stops = [versions.state.subscribe(fit), pictures.state.subscribe(draw)];
    void import("./board-view.ts").then(({ BoardView }) => BoardView.create(at, over, versions.shown, () => {})).then((created) => {
      if (closed) return created.destroy();
      view = created;
      created.editor.setReadOnly(true);
      created.setMask(versions.mask);
      versions.onMask = (mask) => created.setMask(mask);
      draw();
      fit();
    });
    return () => {
      closed = true;
      versions.onMask = undefined;
      stops.forEach((stop) => stop());
      view?.destroy();
    };
  }, [versions, pictures]);
  return (
    <div className="version-stage" ref={host} data-testid="version-stage">
      <div className="overlay" ref={overlay} />
    </div>
  );
}

/** The older versions of the board, over the whole window (ADR-0133). */
export function VersionHistory({ versions, editor, pictures, readOnly, onClose, onCopy }: VersionHistoryProps) {
  const { versions: list, chosen, ready, busy, notice } = useSyncExternalStore(versions.state.subscribe, versions.state.get);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    void versions.load();
    // The board can take the keyboard only once the window is gone.
    return () => editor.focus();
  }, [versions, editor]);
  const copy = async () => {
    const drawing = drawingOf(versions.items, []);
    if (drawing) onCopy(await boardFile(drawing, pictures));
  };
  const version = list?.find(({ id }) => id === chosen);
  return (
    <dialog ref={dialog} className="versions" aria-label="Version history" data-testid="versions" onClose={onClose}>
      <Stage versions={versions} pictures={pictures} />
      <aside>
        <header>
          <h2>Version history</h2>
          <button type="button" className="icon-button" data-testid="versions-close" aria-label="Close the history" title="Close (Escape)" onClick={onClose}><Icon name="close" /></button>
        </header>
        {!readOnly && <NameForm label="Name the board as it is now" action="Keep" busy={busy} onSave={(name) => versions.keep(name)} />}
        {notice && <p role="alert">{notice}</p>}
        {list?.length === 0 && <p>No older version yet. The board keeps one every few minutes while people work on it.</p>}
        <div className="version-list">
          {byDay(list ?? []).map(([day, each]) => (
            <section key={day} aria-label={day}>
              <h3>{day}</h3>
              <ul>{each.map((one) => <VersionRow key={one.id} version={one} versions={versions} readOnly={readOnly} />)}</ul>
            </section>
          ))}
        </div>
        {version && (
          <footer>
            {!readOnly && (
              <button type="button" className="text-button strong" data-testid="version-back" disabled={busy || !ready} onClick={() => void versions.bringBack(editor).then((done) => done && onClose())}>
                Bring this version back
              </button>
            )}
            <button type="button" className="text-button" data-testid="version-copy" disabled={busy || !ready} onClick={() => void copy()}>Copy it to a new board</button>
            {!readOnly && <p>Everyone gets this version. The board as it is now stays in the list, and Undo works too.</p>}
          </footer>
        )}
      </aside>
    </dialog>
  );
}
