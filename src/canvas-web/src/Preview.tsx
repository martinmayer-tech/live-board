import { NO_PAINT, connectorPoints, type BoardItem } from "board-model";
import { unionOf } from "./geometry.ts";
import { shapeOutline } from "./shape-path.ts";

const pointList = (points: readonly { x: number; y: number }[]) => points.map(({ x, y }) => `${Math.round(x)},${Math.round(y)}`).join(" ");
const paint = (colour: string) => (colour === NO_PAINT ? "none" : colour);

function PreviewItem({ item }: { item: BoardItem }) {
  switch (item.kind) {
    case "connector": return <polyline points={pointList(connectorPoints(item))} fill="none" stroke={item.stroke} strokeWidth={5} />;
    case "shape": return <polygon transform={`translate(${item.x} ${item.y})`} points={pointList(shapeOutline(item.shape, item.w, item.h))} fill={paint(item.fill)} stroke={paint(item.stroke)} strokeWidth={4} />;
    case "note": return <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={8} fill={item.colour} stroke="#1a1a1a" strokeOpacity={0.15} strokeWidth={2} />;
    case "card":
    case "table": return <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={4} fill={paint(item.fill)} stroke="#1a1a1a" strokeOpacity={0.3} strokeWidth={3} />;
    case "image": return <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={4} fill="#aeb4bd" />;
    case "web":
    case "media": return <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={6} fill="#d5dcea" />;
    case "ink":
    case "stamp": return null;
    case "frame": return <rect x={item.x} y={item.y} width={item.w} height={item.h} fill={paint(item.fill)} />;
    case "text": return item.fontSize < 18 ? null : <text x={item.x + 8} y={item.y + item.fontSize} fontSize={item.fontSize * 1.4} fontWeight={700} fill={item.textColour}>{item.text}</text>;
  }
}

/** A small drawing of a template, made from its own items. */
export function Preview({ items }: { items: readonly BoardItem[] }) {
  const box = unionOf(items);
  if (!box) return <span className="template-preview" />;
  return (
    <svg className="template-preview" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} fontFamily="system-ui, sans-serif" aria-hidden="true">
      {items.map((item) => <PreviewItem key={item.id} item={item} />)}
    </svg>
  );
}
