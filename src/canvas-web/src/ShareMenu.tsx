import { useRef, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { boardFile, drawingOf, picturesOf, readBoardFile, saveFile, svgFile, type Drawing } from "./board-export.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { Icon } from "./Icon.tsx";
import { measureText } from "./item-text.ts";

export interface ShareProps {
  editor: BoardEditor;
  pictures: BoardPictures;
  /** Draws items as the board does, into a PNG file. */
  snapshot: (drawing: Drawing) => Promise<Blob | null>;
  /** The start of the name of each file. */
  name: string;
  /** Opens a new board with the contents of a board file. */
  onCopy: (file: string) => void;
}

type Kind = "png" | "svg" | "json";
const KINDS: [Kind, string][] = [["png", "Picture (PNG)"], ["svg", "Drawing (SVG)"], ["json", "Board file (JSON)"]];

/** Saves the board or the selection as a file, and adds the contents of a board file. */
export function ShareMenu({ editor, pictures, snapshot, name, onCopy }: ShareProps) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const { selected, readOnly } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const save = async (kind: Kind) => {
    const drawing = drawingOf(items, selected);
    if (!drawing) return;
    let blob: Blob | null;
    if (kind === "png") {
      // The drawing takes only the pictures that the page has, and it never asked for those off the screen.
      await picturesOf(drawing.items, pictures);
      blob = await snapshot(drawing);
    }
    else if (kind === "json") blob = new Blob([await boardFile(drawing, pictures)], { type: "application/json" });
    else {
      const addresses = await picturesOf(drawing.items, pictures);
      blob = new Blob([svgFile(drawing, measureText, (id) => addresses[id])], { type: "image/svg+xml" });
    }
    if (!blob) return setNotice("The browser couldn't draw this file. Choose fewer objects.");
    saveFile(blob, `${name}.${kind}`);
    setOpen(false);
  };
  const copy = async () => {
    const drawing = drawingOf(items, []);
    if (drawing) onCopy(await boardFile(drawing, pictures));
  };
  const read = async (chosen: File | undefined) => {
    if (!chosen) return;
    const found = await readBoardFile(await chosen.text(), pictures);
    if (!found?.length) return setNotice("This file holds no board.");
    editor.insertTemplate(found);
    setOpen(false);
  };
  const toggle = () => {
    setNotice("");
    setOpen(!open);
  };
  return (
    <>
      <button type="button" className="icon-button" data-testid="share" aria-label="Save or open a file" aria-expanded={open} title="Save or open a file" onClick={toggle}>
        <Icon name="share" />
      </button>
      {open && (
        <div className="share-menu bar" role="group" aria-label="Save or open a file" data-testid="share-menu">
          <p>{selected.length ? "Save the selection as" : "Save the board as"}</p>
          {KINDS.map(([kind, label]) => (
            <button key={kind} type="button" className="text-button" data-testid={`save-${kind}`} disabled={items.length === 0} onClick={() => void save(kind)}>{label}</button>
          ))}
          <span className="bar-line across" />
          <button type="button" className="text-button" data-testid="copy-board" disabled={items.length === 0} onClick={() => void copy()}>Copy to a new board</button>
          {!readOnly && (
            <button type="button" className="text-button" data-testid="open-file" onClick={() => file.current?.click()}>Add a board file</button>
          )}
          {notice && <p role="alert">{notice}</p>}
        </div>
      )}
      <input
        ref={file} type="file" hidden accept="application/json,.json" data-testid="board-file" onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}
