import { useEffect, useRef, useSyncExternalStore } from "react";
import { AppSettings } from "./AppSettings.tsx";
import { keyHelp } from "./board-keys.ts";
import type { BoardEditor } from "./board-editor.ts";
import { describeSelection } from "./describe-items.ts";
import { Icon } from "./Icon.tsx";

function KeyList({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="gallery key-list" aria-label="Keys and colours" data-testid="key-list" onClose={onClose}>
      <div className="gallery-body">
        <header>
          <h2>Keys and colours</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <AppSettings />
        <div className="key-groups">
          {keyHelp().map(({ title, keys }) => (
            <section key={title}>
              <h3>{title}</h3>
              <dl>
                {keys.map(([key, does]) => (
                  <div key={does}>
                    <dt><kbd>{key}</kbd></dt>
                    <dd>{does}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}

/** The list of keys, and the words that tell a screen reader what is selected (ADR-0123). */
export function KeyHelp({ editor }: { editor: BoardEditor }) {
  const { selected, help } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  return (
    <>
      <p className="visually-hidden" role="status" data-testid="selection-status">{describeSelection(selected, editor.shown.get().items)}</p>
      {help && <KeyList onClose={() => editor.showHelp(false)} />}
    </>
  );
}
