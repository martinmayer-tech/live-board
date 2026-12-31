import { MAX_DIAGRAM_TEXT, type BoardItem } from "board-model";
import { useEffect, useRef, useState } from "react";
import { diagramItems } from "./diagram-items.ts";
import { unionOf } from "./geometry.ts";
import { Icon } from "./Icon.tsx";
import { FONT } from "./item-text.ts";
import { SvgItems } from "./SvgItems.tsx";

const EXAMPLE = `flowchart TD
  idea([New idea]) --> check{Worth a try?}
  check -->|Yes| build[Build a small version]
  check -->|No| park[(Ideas for later)]
  build --> learn[Ask five people]
  learn --> check`;
const MARGIN = 24;

/** Writes a flowchart as text, with a drawing of it beside the words. */
export function DiagramDialog({ onAdd, onClose }: { onAdd: (items: BoardItem[]) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(EXAMPLE);
  useEffect(() => dialog.current?.showModal(), []);
  const diagram = diagramItems(text);
  const items = "items" in diagram ? diagram.items : [];
  const box = unionOf(items);
  return (
    <dialog ref={dialog} className="gallery diagram" aria-label="Diagram from text" data-testid="diagram-dialog" onClose={onClose}>
      <div className="gallery-body">
        <header>
          <h2>Diagram from text</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div className="diagram-halves">
          <textarea autoFocus spellCheck={false} maxLength={MAX_DIAGRAM_TEXT} aria-label="Flowchart as text" data-testid="diagram-text" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="diagram-preview" data-testid="diagram-preview">
            {box && (
              <svg viewBox={`${box.x - MARGIN} ${box.y - MARGIN} ${box.w + 2 * MARGIN} ${box.h + 2 * MARGIN}`} fontFamily={FONT} role="img" aria-label={`A flowchart with ${items.filter((item) => item.kind === "shape").length} boxes`}>
                <SvgItems items={items} />
              </svg>
            )}
          </div>
        </div>
        <footer>
          <p role="status" data-testid="diagram-problem">
            {"problem" in diagram ? `Not a diagram yet: ${diagram.problem}.` : "Write a box as name[Words], and a link as a --> b. Mermaid flowcharts work too."}
          </p>
          <button
            type="button" className="text-button strong" data-testid="diagram-add" disabled={items.length === 0} onClick={() => {
              onClose();
              onAdd(items);
            }}
          >
            Add to the board
          </button>
        </footer>
      </div>
    </dialog>
  );
}
