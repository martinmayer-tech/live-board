import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import type { BoardSession } from "./board-session.ts";
import type { Point } from "./camera.ts";
import { Icon } from "./Icon.tsx";
import { NotesWindow } from "./NotesWindow.tsx";
import { frameName, framesInOrder, slideBeside, slidePlace } from "./prototype.ts";
import { Light, Slide } from "./Slide.tsx";

/** What a talk needs beside the board: the people, and a way to send the pointer. */
export interface Stage {
  session: BoardSession;
  /** Sends the place of the pointer to the others, as if it were on the board. */
  point: (at: Point | null) => void;
}

/** Shows one frame at a time over the whole window, for this person or for everyone (ADR-0118, ADR-0146). */
export function Player({ editor, pictures, stage, onClose }: { editor: BoardEditor; pictures: BoardPictures; stage?: Stage | undefined; onClose: () => void }) {
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const { readOnly } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const presents = useSyncExternalStore(stage?.session.state.subscribe ?? never, () => stage?.session.presents ?? false);
  const dialog = useRef<HTMLDialogElement>(null);
  const frames = framesInOrder(items);
  const [start] = useState(() => (frames.find((frame) => editor.state.get().selected.some((item) => item.id === frame.id)) ?? frames.find(({ skip }) => !skip) ?? frames[0])?.id ?? "");
  /** The frames that led here. The last one shows now. */
  const [trail, setTrail] = useState([start]);
  const [began] = useState(() => Date.now());
  const [notes, setNotes] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [laser, setLaser] = useState(false);
  const [at, setAt] = useState<Point | null>(null);
  useEffect(() => {
    dialog.current?.showModal();
    // The keys work at once, with no ring around the first link.
    dialog.current?.focus();
  }, []);
  // Someone may delete the frame while it plays.
  const place = Math.max(0, frames.findIndex((frame) => frame.id === trail.at(-1)));
  const frame = frames[place];
  const shown = frame?.id ?? "";
  useEffect(() => {
    if (presents && shown) stage?.session.present(shown);
  }, [stage, presents, shown]);
  useEffect(() => () => {
    stage?.session.present("");
    stage?.point(null);
  }, [stage]);
  const [before, after] = [slideBeside(frames, place, -1), slideBeside(frames, place, 1)];
  const open = (id: string) => setTrail([...trail, id]);
  const back = () => trail.length > 1 && setTrail(trail.slice(0, -1));
  const onKeyDown = (e: Pick<React.KeyboardEvent, "key" | "preventDefault">) => {
    const [next, previous] = [() => after && open(after.id), () => before && open(before.id)];
    const step = { ArrowRight: next, PageDown: next, ArrowLeft: previous, PageUp: previous, Backspace: back, l: () => setLaser(!laser) }[e.key];
    if (!step) return;
    e.preventDefault();
    step();
  };
  const onPoint = (next: Point | null) => {
    if (laser) setAt(next);
    if (presents) stage?.point(next);
  };
  const everyone = stage && !readOnly;
  return (
    <dialog ref={dialog} className="player" tabIndex={-1} aria-label="Play the frames" data-testid="player" onClose={onClose} onKeyDown={onKeyDown}>
      {frame ? (
        <Slide key={frame.id} items={items} frame={frame} pictures={pictures} onOpen={open} onPoint={onPoint} className={laser ? "player-screen lit" : "player-screen"}>
          {laser && at && <Light at={at} frame={frame} />}
        </Slide>
      ) : <p role="status">No frame is left on this board.</p>}
      <div className="player-bar bar" role="toolbar" aria-label="Play the frames">
        <button type="button" className="icon-button" data-testid="player-back" aria-label="Back" title="Back (Backspace)" disabled={trail.length < 2} onClick={back}><Icon name="undo" /></button>
        <span className="bar-line" />
        <button type="button" className="icon-button" data-testid="player-previous" aria-label="Previous frame" title="Previous frame (left arrow)" disabled={!before} onClick={() => before && open(before.id)}><Icon name="previous" /></button>
        <span className="player-place" role="status" data-testid="player-place">{frame && `${frameName(frame)} (${slidePlace(frames, frame)})`}</span>
        <button type="button" className="icon-button" data-testid="player-next" aria-label="Next frame" title="Next frame (right arrow)" disabled={!after} onClick={() => after && open(after.id)}><Icon name="next" /></button>
        <span className="bar-line" />
        <button type="button" className="icon-button" data-testid="player-laser" aria-label="Red light" title="Red light at the pointer (L)" aria-pressed={laser} onClick={() => setLaser(!laser)}><Icon name="laser" /></button>
        <button type="button" className="text-button" data-testid="player-notes" aria-pressed={notes} title="Your notes and the next slide, in a window of their own" onClick={() => { setBlocked(false); setNotes(!notes); }}>Notes</button>
        {everyone && <button type="button" className="text-button" data-testid="player-everyone" aria-pressed={presents} title="Every page shows these slides" onClick={() => stage.session.present(presents ? "" : shown)}>{presents ? "Stop for everyone" : "Show everyone"}</button>}
        <button type="button" className="icon-button" data-testid="player-close" aria-label="Stop" title="Stop (Escape)" onClick={onClose}><Icon name="close" /></button>
      </div>
      {blocked && <p className="player-message" role="alert">Your browser blocked the window with the notes. Allow windows for this page, and press Notes again.</p>}
      {notes && frame && (
        <NotesWindow frame={frame} next={after} items={items} pictures={pictures} began={began} place={slidePlace(frames, frame)} onKeyDown={onKeyDown} onClose={(why) => { setNotes(false); setBlocked(why === "blocked"); }} />
      )}
    </dialog>
  );
}
const never = () => () => undefined;
