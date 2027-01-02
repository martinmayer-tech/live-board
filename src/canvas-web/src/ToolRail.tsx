import { InkPanel } from "./InkPanel.tsx";
import { NoteListDialog, NoteTools } from "./NoteTools.tsx";
import { ShapeChoices } from "./ShapeChoices.tsx";
import { StampPanel } from "./StampPanel.tsx";
import { useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { readBoardFile } from "./board-export.ts";
import type { TemplateClient } from "./own-templates.ts";
import { PictureButton } from "./PictureButton.tsx";
import type { Tool } from "./board-state.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { allParts } from "./wireframes.ts";
import { unionOf } from "./geometry.ts";
import { FONT } from "./item-text.ts";
import { SvgItems } from "./SvgItems.tsx";
import { partItems, templateItems } from "./templates.ts";
import { TemplateGallery } from "./TemplateGallery.tsx";
import { DiagramDialog } from "./DiagramDialog.tsx";

const TOOLS: { tool: Tool; label: string; keys: string; icon: IconName }[] = [
  { tool: { name: "select" }, label: "Select", keys: "V", icon: "select" },
  { tool: { name: "hand" }, label: "Move around", keys: "H", icon: "hand" },
  { tool: { name: "note" }, label: "Sticky note", keys: "N", icon: "note" },
  { tool: { name: "text" }, label: "Text", keys: "T", icon: "text" },
  { tool: { name: "connector" }, label: "Connector", keys: "L", icon: "connector" },
  { tool: { name: "frame" }, label: "Frame", keys: "F", icon: "frame" },
  { tool: { name: "card" }, label: "Task", keys: "K", icon: "card" },
  { tool: { name: "table" }, label: "Table", keys: "B", icon: "table" },
  { tool: { name: "code" }, label: "Code", keys: "X", icon: "code" },
  { tool: { name: "doc" }, label: "Document", keys: "W", icon: "doc" },
  { tool: { name: "comment" }, label: "Comment", keys: "C", icon: "comment" },
];

function PartsPanel({ onPick }: { onPick: (part: string) => void }) {
  return (
    <div className="rail-panel parts-panel bar" role="group" aria-label="Screens and parts" data-testid="parts-panel">
      {allParts().map((part) => {
        const items = partItems(part);
        const box = unionOf(items);
        const isScreen = items[0]?.kind === "frame";
        return (
          <button key={part.id} type="button" className="part-card" data-testid={`part-${part.id}`} onClick={() => onPick(part.id)}>
            {box && (
              <svg viewBox={`${box.x - 4} ${box.y - 4} ${box.w + 8} ${box.h + 8}`} fontFamily={FONT} aria-hidden="true">
                {isScreen ? <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="#ffffff" stroke="#81858c" strokeWidth={box.h / 60} /> : <SvgItems items={items} />}
              </svg>
            )}
            {part.name}
          </button>
        );
      })}
    </div>
  );
}

/** The tools at the left edge. A press on the board then uses the chosen one. */
export function ToolRail({ editor, pictures, templates }: { editor: BoardEditor; pictures: BoardPictures; templates?: TemplateClient | undefined }) {
  const { tool, noteColour } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const [open, setOpen] = useState<"shapes" | "stamps" | "parts" | null>(null);
  const [dialog, setDialog] = useState<"gallery" | "diagram" | "list" | null>(null);
  const close = () => setDialog(null);
  const choose = (next: Tool) => {
    setOpen(null);
    editor.setTool(next);
    editor.focus();
  };
  const drawing = tool.name === "pen" || tool.name === "highlighter" || tool.name === "eraser" ? tool.name : null;
  const addOwn = (_: string, file: string) =>
    void readBoardFile(file, pictures).then((found) => {
      if (found) editor.insertTemplate(found);
    });
  const toggle = (panel: "shapes" | "stamps" | "parts") => {
    if (drawing) editor.setTool({ name: "select" });
    setOpen(open === panel ? null : panel);
  };
  return (
    <div className="tool-rail bar" role="toolbar" aria-label="Tools" aria-orientation="vertical">
      {TOOLS.map(({ tool: own, label, keys, icon }) => (
        <button key={label} type="button" className="icon-button" data-testid={`tool-${own.name}`} aria-label={label} aria-pressed={tool.name === own.name} aria-keyshortcuts={keys} title={`${label} (${keys})`} onClick={() => choose(own)}>
          <Icon name={icon} />
        </button>
      ))}
      <button type="button" className="icon-button" data-testid="tool-shapes" aria-label="Shapes" aria-expanded={open === "shapes"} aria-pressed={tool.name === "shape"} title="Shapes (R, O, D)" onClick={() => toggle("shapes")}>
        <Icon name="shapes" />
      </button>
      <button type="button" className="icon-button" data-testid="tool-pen" aria-label="Draw" aria-pressed={drawing !== null} aria-keyshortcuts="P" title="Draw (P, M, E)" onClick={() => choose({ name: "pen" })}>
        <Icon name="pen" />
      </button>
      <PictureButton editor={editor} pictures={pictures} />
      <button type="button" className="icon-button" data-testid="tool-stamps" aria-label="Stamps, emoji, and icons" aria-expanded={open === "stamps"} aria-pressed={tool.name === "stamp" || tool.name === "icon"} title="Stamps, emoji, and icons (S)" onClick={() => toggle("stamps")}>
        <Icon name="stamp" />
      </button>
      <button type="button" className="icon-button" data-testid="tool-parts" aria-label="Screens and parts" aria-expanded={open === "parts"} aria-pressed={tool.name === "part"} title="Screens and parts" onClick={() => toggle("parts")}>
        <Icon name="wireframe" />
      </button>
      <span className="bar-line across" />
      <button type="button" className="icon-button" data-testid="tool-templates" aria-label="Templates" aria-haspopup="dialog" title="Templates" onClick={() => setDialog("gallery")}>
        <Icon name="templates" />
      </button>
      {dialog === "gallery" && <TemplateGallery onPick={(template) => editor.insertTemplate(templateItems(template))} onClose={close} onDiagram={() => setDialog("diagram")} own={templates && { client: templates, onPick: addOwn }} />}
      {dialog === "diagram" && <DiagramDialog onAdd={(items) => editor.insertTemplate(items)} onClose={close} />}
      {dialog === "list" && <NoteListDialog editor={editor} onClose={close} />}
      {tool.name === "note" && !open && <NoteTools editor={editor} colour={noteColour} onList={() => setDialog("list")} />}
      {drawing && <InkPanel editor={editor} tool={drawing} />}
      {open === "stamps" && !drawing && <StampPanel chosen={tool} onPick={choose} />}
      {open === "parts" && !drawing && <PartsPanel onPick={(part) => choose({ name: "part", part })} />}
      {open === "shapes" && !drawing && (
        <div className="rail-panel shape-panel scroll-panel bar" role="group" aria-label="Shapes">
          <ShapeChoices onPick={(shape) => choose({ name: "shape", shape })} />
        </div>
      )}
    </div>
  );
}
