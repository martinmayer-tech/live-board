import type { BoardItem } from "board-model";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { BoardPictures } from "./board-pictures.ts";
import type { Point } from "./camera.ts";
import type { FrameItem } from "./item-shape.ts";
import { FONT } from "./item-text.ts";
import { frameName, hotspots, screenOf, slidePoint } from "./prototype.ts";
import { SvgItems } from "./SvgItems.tsx";

interface SlideProps {
  items: readonly BoardItem[];
  frame: FrameItem;
  pictures: BoardPictures;
  /** Opens the frame behind a linked object. Without it, no object opens one. */
  onOpen?: (id: string) => void;
  /** Receives the place of the pointer on the board, and null beside the frame. */
  onPoint?: (at: Point | null) => void;
  className?: string;
  children?: ReactNode;
}

/** One frame as large as it fits. A press beside the links shows where they are (ADR-0118). */
export function Slide({ items, frame, pictures, onOpen, onPoint, className = "player-screen", children }: SlideProps) {
  // A picture that comes while the frame shows draws it again.
  useSyncExternalStore(pictures.state.subscribe, () => pictures.state.get().loaded);
  const [hint, setHint] = useState(0);
  const box = `${frame.x} ${frame.y} ${frame.w} ${frame.h}`;
  return (
    <svg
      className={className} viewBox={box} fontFamily={FONT} data-testid="player-screen" onClick={() => setHint(hint + 1)}
      onPointerMove={onPoint && ((e) => onPoint(slidePoint(frame, e.currentTarget.getBoundingClientRect(), e)))} onPointerLeave={onPoint && (() => onPoint(null))}
    >
      {/* The inner drawing cuts off what crosses the edge of the frame. */}
      <svg x={frame.x} y={frame.y} width={frame.w} height={frame.h} viewBox={box}>
        <SvgItems items={screenOf(items, frame)} addressOf={pictures.addressOf} />
        {onOpen && hotspots(items, frame).map(({ item, to }) => (
          <rect
            key={`${item.id}:${hint}`} className={hint ? "hotspot hinted" : "hotspot"} data-testid="hotspot" x={item.x} y={item.y} width={item.w} height={item.h} rx={4} role="button" tabIndex={0} aria-label={`Go to ${frameName(to)}`}
            onClick={(e) => { e.stopPropagation(); onOpen(to.id); }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              onOpen(to.id);
            }}
          />
        ))}
        {children}
      </svg>
    </svg>
  );
}

/** The red light of a presenter. It is as large on a small frame as on a large one. */
export function Light({ at, frame }: { at: Point; frame: FrameItem }) {
  const size = Math.max(frame.w, frame.h) / 120;
  return (
    <g className="laser" data-testid="laser" pointerEvents="none">
      <circle cx={at.x} cy={at.y} r={size * 2.2} fill="#ff2d2d" opacity={0.3} />
      <circle cx={at.x} cy={at.y} r={size} fill="#ff2d2d" stroke="#fff" strokeWidth={size / 4} />
    </g>
  );
}
