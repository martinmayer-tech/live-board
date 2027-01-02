import { useEffect, useRef, useState } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { Icon } from "./Icon.tsx";
import { MAX_LINES, notesFromText } from "./paste-text.ts";
import { NOTE_COLOURS } from "./style-fields.ts";
import { Swatches } from "./Swatches.tsx";

/** The colour of the next note, and the way to many notes at once. It shows while the note tool is in use. */
export function NoteTools({ editor, colour, onList }: { editor: BoardEditor; colour: string; onList: () => void }) {
  return (
    <div className="rail-panel ink-panel bar" role="group" aria-label="New notes" data-testid="note-tools" onClick={editor.focusAfterPointer}>
      <Swatches label="Colour of the next note" colours={NOTE_COLOURS} value={colour} onPick={(next) => editor.setNoteColour(next)} />
      <button type="button" className="text-button" data-testid="notes-from-list" aria-haspopup="dialog" onClick={onList}>Notes from a list</button>
    </div>
  );
}

/** Takes a list, and says how many notes it makes before any of them is on the board. */
export function NoteListDialog({ editor, onClose }: { editor: BoardEditor; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  useEffect(() => dialog.current?.showModal(), []);
  const count = notesFromText(text).length;
  const words = count === 1 ? "1 note" : `${count} notes`;
  return (
    <dialog ref={dialog} className="gallery note-list" aria-label="Notes from a list" data-testid="note-list" onClose={onClose}>
      <div className="gallery-body">
        <header>
          <h2>Notes from a list</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <textarea autoFocus rows={12} aria-label="One note for each line" placeholder="Write or paste one line for each note" data-testid="note-list-text" value={text} onChange={(e) => setText(e.target.value)} />
        <footer>
          <p role="status">{count === MAX_LINES ? `The first ${MAX_LINES} lines make a note each.` : `This list makes ${words}.`}</p>
          <button
            type="button" className="text-button strong" data-testid="note-list-add" disabled={count === 0} onClick={() => {
              onClose();
              editor.addNotes(text);
            }}
          >
            {count === 0 ? "Add notes" : `Add ${words}`}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
