import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import { Icon } from "./Icon.tsx";
import { frameName, framesInOrder, hotspots, screenOf } from "./prototype.ts";
import { FONT } from "./item-text.ts";
import { SvgItems } from "./SvgItems.tsx";

/** Shows one frame at a time over the whole window. A press on a linked object opens its frame (ADR-0118). */
export function Player({ editor, pictures, onClose }: { editor: BoardEditor; pictures: BoardPictures; onClose: () => void }) {
  // A picture that comes while a frame shows draws it again.
  useSyncExternalStore(pictures.state.subscribe, () => pictures.state.get().loaded);
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const dialog = useRef<HTMLDialogElement>(null);
  const frames = framesInOrder(items);
  const [start] = useState(() => (frames.find((frame) => editor.state.get().selected.some((item) => item.id === frame.id)) ?? frames[0])?.id ?? "");
  /** The frames that led here. The last one shows now. */
  const [trail, setTrail] = useState([start]);
  const [hint, setHint] = useState(0);
  useEffect(() => {
    dialog.current?.showModal();
    // The keys work at once, with no ring around the first link.
    dialog.current?.focus();
  }, []);
  // Someone may delete the frame while it plays.
  const at = Math.max(0, frames.findIndex((frame) => frame.id === trail.at(-1)));
  const frame = frames[at];
  const open = (id: string) => {
    setHint(0);
    setTrail([...trail, id]);
  };
  const turn = (by: number) => {
    const next = frames[at + by];
    if (next) open(next.id);
  };
  const back = () => trail.length > 1 && setTrail(trail.slice(0, -1));
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: () => turn(1), PageDown: () => turn(1), ArrowLeft: () => turn(-1), PageUp: () => turn(-1), Backspace: back }[e.key];
    if (!step) return;
    e.preventDefault();
    step();
  };
  const spots = frame ? hotspots(items, frame) : [];
  return (
    <dialog ref={dialog} className="player" tabIndex={-1} aria-label="Play the frames" data-testid="player" onClose={onClose} onKeyDown={onKeyDown}>
      {frame ? (
        <svg className="player-screen" viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`} fontFamily={FONT} onClick={() => setHint(hint + 1)} data-testid="player-screen">
          {/* The inner drawing cuts off what crosses the edge of the frame. */}
          <svg x={frame.x} y={frame.y} width={frame.w} height={frame.h} viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`}>
            <SvgItems items={screenOf(items, frame)} addressOf={pictures.addressOf} />
            {spots.map(({ item, to }) => (
              <rect
                key={`${item.id}:${hint}`} className={hint ? "hotspot hinted" : "hotspot"} data-testid="hotspot" x={item.x} y={item.y} width={item.w} height={item.h} rx={4} role="button" tabIndex={0} aria-label={`Go to ${frameName(to)}`}
                onClick={(e) => { e.stopPropagation(); open(to.id); }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  open(to.id);
                }}
              />
            ))}
          </svg>
        </svg>
      ) : <p role="status">No frame is left on this board.</p>}
      <div className="player-bar bar" role="toolbar" aria-label="Play the frames">
        <button type="button" className="icon-button" data-testid="player-back" aria-label="Back" title="Back (Backspace)" disabled={trail.length < 2} onClick={back}><Icon name="undo" /></button>
        <span className="bar-line" />
        <button type="button" className="icon-button" data-testid="player-previous" aria-label="Previous frame" title="Previous frame (left arrow)" disabled={at === 0} onClick={() => turn(-1)}><Icon name="previous" /></button>
        <span className="player-place" role="status" data-testid="player-place">{frame && `${frameName(frame)} (${at + 1} of ${frames.length})`}</span>
        <button type="button" className="icon-button" data-testid="player-next" aria-label="Next frame" title="Next frame (right arrow)" disabled={at >= frames.length - 1} onClick={() => turn(1)}><Icon name="next" /></button>
        <span className="bar-line" />
        <button type="button" className="icon-button" data-testid="player-close" aria-label="Stop" title="Stop (Escape)" onClick={onClose}><Icon name="close" /></button>
      </div>
    </dialog>
  );
}
