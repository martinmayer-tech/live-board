import { STAMPS } from "board-model";
import type { BoardEditor } from "./board-editor.ts";
import type { InkTool, Tool } from "./board-state.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Swatches } from "./Swatches.tsx";
import { HIGHLIGHTS, PAINTS } from "./style-fields.ts";

const WIDTHS: Record<InkTool, number[]> = { pen: [2, 4, 8, 14], highlighter: [12, 20, 32, 48] };
const TOOLS: [Tool & { name: "pen" | "highlighter" | "eraser" }, string, string, IconName][] = [
  [{ name: "pen" }, "Pen", "P", "pen"], [{ name: "highlighter" }, "Highlighter", "M", "highlighter"], [{ name: "eraser" }, "Eraser", "E", "eraser"],
];

/** The choices for drawing by hand. It stays open while a drawing tool is in use. */
export function InkPanel({ editor, tool }: { editor: BoardEditor; tool: "pen" | "highlighter" | "eraser" }) {
  const looks = editor.state.get().ink;
  return (
    <div className="rail-panel ink-panel bar" role="group" aria-label="Drawing" onClick={editor.focusAfterPointer}>
      <div className="panel-row">
        {TOOLS.map(([own, label, key, icon]) => (
          <button key={own.name} type="button" className="icon-button" data-testid={`ink-${own.name}`} aria-label={label} aria-keyshortcuts={key} title={`${label} (${key})`} aria-pressed={tool === own.name} onClick={() => editor.setTool(own)}>
            <Icon name={icon} />
          </button>
        ))}
      </div>
      {tool !== "eraser" && (
        <>
          <div className="panel-row" role="group" aria-label="Line width">
            {WIDTHS[tool].map((strokeWidth, i) => (
              <button key={strokeWidth} type="button" className="icon-button" aria-label={`${strokeWidth} px`} title={`${strokeWidth} px`} aria-pressed={looks[tool].strokeWidth === strokeWidth} onClick={() => editor.setInk(tool, { strokeWidth })}>
                <span className="width-dot" style={{ width: 5 + i * 5, height: 5 + i * 5 }} />
              </button>
            ))}
          </div>
          <Swatches label="Ink colour" colours={tool === "pen" ? PAINTS.slice(1) : HIGHLIGHTS} value={looks[tool].stroke} onPick={(stroke) => editor.setInk(tool, { stroke })} />
        </>
      )}
    </div>
  );
}

export const STAMP_LABELS: Record<(typeof STAMPS)[number], string> = {
  "👍": "Thumbs up", "👎": "Thumbs down", "❤️": "Heart", "🎉": "Party", "⭐": "Star", "✅": "Done", "❌": "Cross", "❓": "Question",
  "🔥": "Fire", "💡": "Idea", "🚀": "Rocket", "👀": "Eyes", "😂": "Laugh", "😮": "Surprise", "🙏": "Thanks", "⚠️": "Warning",
};

export function StampPanel({ onPick, chosen }: { onPick: (tool: Tool) => void; chosen: Tool }) {
  return (
    <div className="rail-panel stamp-panel bar" role="group" aria-label="Stamps">
      {STAMPS.map((stamp) => (
        <button key={stamp} type="button" className="icon-button" data-testid={`stamp-${STAMP_LABELS[stamp].toLowerCase().replace(" ", "-")}`} aria-label={STAMP_LABELS[stamp]} title={STAMP_LABELS[stamp]} aria-pressed={chosen.name === "stamp" && chosen.stamp === stamp} onClick={() => onPick({ name: "stamp", stamp })}>
          {stamp}
        </button>
      ))}
    </div>
  );
}
