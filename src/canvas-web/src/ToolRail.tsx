import { SHAPES, type ShapeName } from "board-model";
import { useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { Tool } from "./board-state.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { shapeDetails, shapeOutline } from "./shape-path.ts";
import { TemplateGallery } from "./TemplateGallery.tsx";

const TOOLS: { tool: Tool; label: string; keys: string; icon: IconName }[] = [
  { tool: { name: "select" }, label: "Select", keys: "V", icon: "select" },
  { tool: { name: "hand" }, label: "Move around", keys: "H", icon: "hand" },
  { tool: { name: "note" }, label: "Sticky note", keys: "N", icon: "note" },
  { tool: { name: "text" }, label: "Text", keys: "T", icon: "text" },
  { tool: { name: "connector" }, label: "Connector", keys: "L", icon: "connector" },
  { tool: { name: "frame" }, label: "Frame", keys: "F", icon: "frame" },
];

export const SHAPE_LABELS: Record<ShapeName, string> = {
  rect: "Rectangle",
  round: "Rounded rectangle",
  ellipse: "Ellipse",
  diamond: "Diamond",
  triangle: "Triangle",
  parallelogram: "Parallelogram",
  hexagon: "Hexagon",
  cylinder: "Cylinder",
  document: "Document",
  star: "Star",
  arrow: "Block arrow",
  cloud: "Cloud",
};

export function ShapeIcon({ shape }: { shape: ShapeName }) {
  const [w, h] = [24, shape === "ellipse" || shape === "star" ? 24 : 18];
  const points = (line: { x: number; y: number }[]) => line.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  // A small radius reads better at this size.
  const outline = shape === "round" ? shapeOutline(shape, w * 2.5, h * 2.5).map(({ x, y }) => ({ x: x / 2.5, y: y / 2.5 })) : shapeOutline(shape, w, h);
  return (
    <svg width="28" height="28" viewBox={`-2 ${(h - 28) / 2} 28 28`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
      <polygon points={points(outline)} />
      {shapeDetails(shape, w, h).map((line, i) => (
        <polyline key={i} points={points(line)} />
      ))}
    </svg>
  );
}

/** The tools at the left edge. A press on the board then uses the chosen one. */
export function ToolRail({ editor }: { editor: BoardEditor }) {
  const { tool } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const [shapesOpen, setShapesOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const choose = (next: Tool) => {
    setShapesOpen(false);
    editor.setTool(next);
    editor.focus();
  };
  return (
    <div className="tool-rail bar" role="toolbar" aria-label="Tools" aria-orientation="vertical">
      {TOOLS.map(({ tool: own, label, keys, icon }) => (
        <button key={label} type="button" className="icon-button" data-testid={`tool-${own.name}`} aria-label={label} aria-pressed={tool.name === own.name} aria-keyshortcuts={keys} title={`${label} (${keys})`} onClick={() => choose(own)}>
          <Icon name={icon} />
        </button>
      ))}
      <button type="button" className="icon-button" data-testid="tool-shapes" aria-label="Shapes" aria-expanded={shapesOpen} aria-pressed={tool.name === "shape"} title="Shapes (R, O, D)" onClick={() => setShapesOpen(!shapesOpen)}>
        <Icon name="shapes" />
      </button>
      <span className="bar-line across" />
      <button type="button" className="icon-button" data-testid="tool-templates" aria-label="Templates" aria-haspopup="dialog" title="Templates" onClick={() => setGalleryOpen(true)}>
        <Icon name="templates" />
      </button>
      {galleryOpen && <TemplateGallery editor={editor} onClose={() => setGalleryOpen(false)} />}
      {shapesOpen && (
        <div className="rail-panel bar" role="group" aria-label="Shapes">
          {SHAPES.map((shape) => (
            <button key={shape} type="button" className="icon-button" data-testid={`shape-${shape}`} aria-label={SHAPE_LABELS[shape]} title={SHAPE_LABELS[shape]} onClick={() => choose({ name: "shape", shape })}>
              <ShapeIcon shape={shape} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
