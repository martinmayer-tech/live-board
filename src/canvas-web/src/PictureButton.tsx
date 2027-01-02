import { useRef, useSyncExternalStore } from "react";
import { addFiles } from "./add-pictures.ts";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { DIAGRAM_TYPES } from "./diagram-files.ts";
import { Icon } from "./Icon.tsx";

/** Picks picture files, and says how the pictures get on, also for a paste or a drop. */
export function PictureButton({ editor, pictures }: { editor: BoardEditor; pictures: BoardPictures }) {
  const file = useRef<HTMLInputElement>(null);
  const { busy, notice } = useSyncExternalStore(pictures.state.subscribe, pictures.state.get);
  return (
    <>
      <button type="button" className="icon-button" data-testid="tool-picture" aria-label="Picture, document, diagram, or CSV file" title="Picture, Markdown, CSV, draw.io, or Visio file. You can also drop one" onClick={() => file.current?.click()}>
        <Icon name="picture" />
      </button>
      <input
        ref={file} type="file" hidden multiple accept={`image/png,image/jpeg,image/webp,image/gif,.md,.markdown,.txt,.csv,.tsv,${DIAGRAM_TYPES}`} data-testid="picture-file" onChange={(e) => {
          void addFiles([...(e.target.files ?? [])], pictures, editor);
          e.target.value = "";
        }}
      />
      {(busy > 0 || notice) && (
        <div className="picture-notice bar" role={notice ? "alert" : "status"} data-testid="picture-notice">
          {notice || "Adding the picture"}
          {notice && <button type="button" className="icon-button" aria-label="Close" onClick={() => pictures.dismiss()}><Icon name="close" size={16} /></button>}
        </div>
      )}
    </>
  );
}
