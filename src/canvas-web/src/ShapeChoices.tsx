import type { ShapeName } from "board-model";
import { SHAPE_GROUPS, SHAPE_LABELS } from "./shape-labels.ts";
import { shapeDetails, shapeOutline } from "./shape-path.ts";

/** These read better in a square. */
const SQUARE: ReadonlySet<ShapeName> = new Set<ShapeName>([
  "ellipse", "star", "pentagon", "octagon", "plus", "heart", "junction", "joinOr", "eventMiddle", "eventEnd", "eventMessage", "eventTimer",
  "gatewayOnly", "gatewayAll", "gatewayAny", "cube", "person", "server", "router",
]);

export function ShapeIcon({ shape }: { shape: ShapeName }) {
  const [w, h] = shape === "phone" ? [14, 24] : shape === "tape" ? [24, 8] : [24, SQUARE.has(shape) ? 24 : 18];
  const points = (line: { x: number; y: number }[]) => line.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  // A small radius reads better at this size.
  const outline = shape === "round" ? shapeOutline(shape, w * 2.5, h * 2.5).map(({ x, y }) => ({ x: x / 2.5, y: y / 2.5 })) : shapeOutline(shape, w, h);
  return (
    <svg width="28" height="28" viewBox={`${(w - 28) / 2} ${(h - 28) / 2} 28 28`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
      <polygon points={points(outline)} />
      {shape === "classBox" && <path d={`M0 ${h * 0.35}h${w}M0 ${h * 0.68}h${w}`} strokeWidth="1.3" />}
      {shapeDetails(shape, w, h).map((line, i) => <polyline key={i} points={points(line)} strokeWidth={shape === "eventEnd" ? 2 : 1.3} />)}
    </svg>
  );
}

/** Every shape, in groups with a title. */
export function ShapeChoices({ value, onPick }: { value?: unknown; onPick: (shape: ShapeName) => void }) {
  return SHAPE_GROUPS.map(({ title, shapes }) => (
    <div key={title} className="shape-group" role="group" aria-label={title}>
      <p aria-hidden="true">{title}</p>
      {shapes.map((shape) => (
        <button key={shape} type="button" className="icon-button" data-testid={`shape-${shape}`} aria-label={SHAPE_LABELS[shape]} title={SHAPE_LABELS[shape]} aria-pressed={value === undefined ? undefined : value === shape} onClick={() => onPick(shape)}>
          <ShapeIcon shape={shape} />
        </button>
      ))}
    </div>
  ));
}
