import { useRef, useSyncExternalStore } from "react";
import { MEDIA_TYPES } from "./add-media.ts";
import { addFiles } from "./add-pictures.ts";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { DIAGRAM_TYPES } from "./diagram-files.ts";
import { Icon } from "./Icon.tsx";

interface PictureButtonProps {
  editor: BoardEditor;
  pictures: BoardPictures;
  open: boolean;
  onToggle: () => void;
}

const CHOICES = [["file", "file", "File"], ["web", "web", "Web page"], ["voice", "record", "Voice note"]] as const;

/** Adds files, web pages, and voice notes, and says how a file gets on, also for a paste or a drop. */
export function PictureButton({ editor, pictures, open, onToggle }: PictureButtonProps) {
  const file = useRef<HTMLInputElement>(null);
  const { busy, notice } = useSyncExternalStore(pictures.state.subscribe, pictures.state.get);
  const { adding } = useSyncExternalStore(pictures.media.state.subscribe, pictures.media.state.get);
  const choose = (id: (typeof CHOICES)[number][0]) => {
    onToggle();
    if (id === "file") file.current?.click();
    else editor.showDialog(id);
  };
  return (
    <>
      <button type="button" className="icon-button" data-testid="tool-picture" aria-label="Files, web pages, and voice notes" aria-expanded={open} title="Files, web pages, and voice notes. You can also drop a file, or paste an address" onClick={onToggle}>
        <Icon name="picture" />
      </button>
      <input
        ref={file} type="file" hidden multiple accept={`image/png,image/jpeg,image/webp,image/gif,.pdf,.md,.markdown,.txt,.csv,.tsv,${MEDIA_TYPES},${DIAGRAM_TYPES}`} data-testid="picture-file" onChange={(e) => {
          void addFiles([...(e.target.files ?? [])], pictures, editor);
          e.target.value = "";
        }}
      />
      {open && (
        <div className="rail-panel files-panel bar" role="group" aria-label="Add to the board" data-testid="files-panel">
          {CHOICES.map(([id, icon, label]) => (
            <button key={id} type="button" className="text-button" data-testid={`add-${id}`} onClick={() => choose(id)}><Icon name={icon} size={18} /> {label}</button>
          ))}
          <p>Pictures, videos, sounds, PDF, Markdown, CSV, draw.io, and Visio files. You can also drop a file on the board, or paste an address.</p>
        </div>
      )}
      {(busy > 0 || notice || adding) && (
        <div className="picture-notice bar" role={notice ? "alert" : "status"} data-testid="picture-notice">
          {notice || (adding ? `Adding ${adding.name}: ${Math.round(adding.share * 100)}%` : "Adding the picture")}
          {!notice && adding && <button type="button" className="text-button" data-testid="stop-file" onClick={() => pictures.media.cancel()}>Stop</button>}
          {notice && <button type="button" className="icon-button" aria-label="Close" onClick={() => pictures.dismiss()}><Icon name="close" size={16} /></button>}
        </div>
      )}
    </>
  );
}
