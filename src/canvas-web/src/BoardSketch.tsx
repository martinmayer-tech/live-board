import type { Sketch } from "board-model";

/** A small drawing of a board from its digest. It holds no words (ADR-0147). */
export function BoardSketch({ sketch }: { sketch: Sketch | undefined }) {
  if (!sketch || sketch.marks.length === 0) return <span className="board-sketch" />;
  return (
    <svg className="board-sketch" viewBox={`-6 -6 ${sketch.w + 12} ${sketch.h + 12}`} aria-hidden="true">
      {sketch.marks.map(([kind, x, y, a, b, colour], place) => {
        if (kind === "line") return <line key={place} x1={x} y1={y} x2={a} y2={b} stroke={colour} strokeWidth={2} />;
        if (kind === "round") return <ellipse key={place} cx={x + a / 2} cy={y + b / 2} rx={a / 2} ry={b / 2} fill={colour} stroke="#1a1a1a" strokeOpacity={0.2} />;
        const bare = kind === "outline";
        return <rect key={place} x={x} y={y} width={a} height={b} rx={2} fill={bare ? "none" : colour} stroke={bare ? colour : "#1a1a1a"} strokeOpacity={bare ? 1 : 0.2} strokeWidth={bare ? 2 : 1} />;
      })}
    </svg>
  );
}
