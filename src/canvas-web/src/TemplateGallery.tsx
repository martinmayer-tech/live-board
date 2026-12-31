import { NO_PAINT, connectorPoints, type BoardItem } from "board-model";
import { useEffect, useRef, useState } from "react";
import { unionOf } from "./geometry.ts";
import { Icon } from "./Icon.tsx";
import { shapeOutline } from "./shape-path.ts";
import { TEMPLATE_GROUPS, findTemplates, templateItems, type Template } from "./templates.ts";

const pointList = (points: readonly { x: number; y: number }[]) => points.map(({ x, y }) => `${Math.round(x)},${Math.round(y)}`).join(" ");
const paint = (colour: string) => (colour === NO_PAINT ? "none" : colour);

function PreviewItem({ item }: { item: BoardItem }) {
  switch (item.kind) {
    case "connector": return <polyline points={pointList(connectorPoints(item))} fill="none" stroke={item.stroke} strokeWidth={5} />;
    case "shape": return <polygon transform={`translate(${item.x} ${item.y})`} points={pointList(shapeOutline(item.shape, item.w, item.h))} fill={paint(item.fill)} stroke={paint(item.stroke)} strokeWidth={4} />;
    case "note": return <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={8} fill={item.colour} stroke="#1a1a1a" strokeOpacity={0.15} strokeWidth={2} />;
    case "card":
    case "table": return <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={4} fill={paint(item.fill)} stroke="#1a1a1a" strokeOpacity={0.3} strokeWidth={3} />;
    case "ink":
    case "image":
    case "stamp": return null;
    case "frame": return <rect x={item.x} y={item.y} width={item.w} height={item.h} fill={paint(item.fill)} />;
    case "text": return item.fontSize < 18 ? null : <text x={item.x + 8} y={item.y + item.fontSize} fontSize={item.fontSize * 1.4} fontWeight={700} fill={item.textColour}>{item.text}</text>;
  }
}

/** A small drawing of a template, made from its own items. */
export function Preview({ template }: { template: Template }) {
  const items = templateItems(template);
  const box = unionOf(items);
  if (!box) return null;
  return (
    <svg className="template-preview" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} fontFamily="system-ui, sans-serif" aria-hidden="true">
      {items.map((item) => <PreviewItem key={item.id} item={item} />)}
    </svg>
  );
}

/** Every template, by group, with a search. The browser gives a modal dialog its focus trap and its Escape key. */
export function TemplateGallery({ onPick, onClose, onDiagram }: { onPick: (template: Template) => void; onClose: () => void; onDiagram?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  useEffect(() => dialog.current?.showModal(), []);
  const found = findTemplates(search);
  const pick = (template: Template) => {
    onClose();
    onPick(template);
  };
  return (
    <dialog ref={dialog} className="gallery" aria-label="Templates" data-testid="template-gallery" onClose={onClose} onClick={(e) => e.target === dialog.current && onClose()}>
      <div className="gallery-body">
        <header>
          <h2>Templates</h2>
          <input type="search" autoFocus placeholder="Search templates" aria-label="Search templates" value={search} onChange={(e) => setSearch(e.target.value)} />
          {onDiagram && <button type="button" className="text-button strong" data-testid="diagram-open" onClick={onDiagram}>Diagram from text</button>}
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {found.length === 0 && <p role="status">No template matches. Try another word.</p>}
        {TEMPLATE_GROUPS.map((group) => {
          const list = found.filter((template) => template.group === group);
          return list.length === 0 ? null : (
            <section key={group} aria-label={group}>
              <h3>{group}</h3>
              <div className="gallery-grid">
                {list.map((template) => (
                  <button key={template.id} type="button" className="template-card" data-testid={`template-${template.id}`} onClick={() => pick(template)}>
                    <Preview template={template} />
                    <strong>{template.name}</strong>
                    <span>{template.use}</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </dialog>
  );
}
