import { MAX_SPEAKER_NOTES, MAX_WALK_TITLE } from "board-model";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { clockText } from "./board-session.ts";
import type { BoardWalks } from "./board-walks.ts";
import type { Walk } from "./walk-client.ts";
import { Icon } from "./Icon.tsx";
import type { FrameItem } from "./item-shape.ts";
import { frameName, framesInOrder, stepsAfterMove } from "./prototype.ts";
import { Switch } from "./SessionPanel.tsx";

/** The slides of the board, and the walks that people recorded (ADR-0146). */
export function PresentPanel({ editor, walks }: { editor: BoardEditor; walks: BoardWalks }) {
  const { panel } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  if (panel !== "present") return null;
  return (
    <div className="present-panel scroll-panel bar" role="group" aria-label="Slides and walks" data-testid="present-panel" onKeyDown={(e) => e.key === "Escape" && editor.showPanel(null)}>
      <header>
        <strong>Slides and walks</strong>
        <button type="button" className="icon-button" data-testid="present-close" aria-label="Close the panel" title="Close (Escape)" onClick={() => editor.showPanel(null)}><Icon name="close" size={18} /></button>
      </header>
      <details className="session-part" open data-testid="part-slides">
        <summary>Slides</summary>
        <Slides editor={editor} />
      </details>
      <details className="session-part" open data-testid="part-walks">
        <summary>Recorded walks</summary>
        <Walks editor={editor} walks={walks} />
      </details>
    </div>
  );
}

function Slides({ editor }: { editor: BoardEditor }) {
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const frames = framesInOrder(items);
  if (frames.length === 0) return <p>Each frame is a slide. Add a frame with F.</p>;
  return <ol className="slide-list">{frames.map((frame, i) => <SlideRow key={frame.id} editor={editor} frames={frames} frame={frame} at={i} />)}</ol>;
}

function SlideRow({ editor, frames, frame, at }: { editor: BoardEditor; frames: readonly FrameItem[]; frame: FrameItem; at: number }) {
  const { readOnly } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const [open, setOpen] = useState(false);
  const name = frameName(frame);
  const fixed = readOnly || frame.locked;
  const move = (by: 1 | -1) => editor.change(stepsAfterMove(frames, frame.id, by));
  return (
    <li className={frame.skip ? "slide-row hidden-slide" : "slide-row"}>
      <div className="panel-row">
        <button type="button" className="text-button slide-name" title="Show it on the board" onClick={() => { editor.select([frame.id]); editor.zoomFit([frame]); }}>{name}</button>
        {!readOnly && (
          <>
            <button type="button" className="icon-button" aria-label={`Move ${name} up`} title="Earlier" disabled={at === 0} onClick={() => move(-1)}><Icon name="up" size={18} /></button>
            <button type="button" className="icon-button" aria-label={`Move ${name} down`} title="Later" disabled={at === frames.length - 1} onClick={() => move(1)}><Icon name="down" size={18} /></button>
          </>
        )}
        <button type="button" className="text-button" data-testid="slide-notes" aria-expanded={open} aria-label={`Notes of ${name}`} onClick={() => setOpen(!open)}>Notes{frame.notes ? " •" : ""}</button>
      </div>
      {open && (
        <>
          <NotesField key={frame.notes} frame={frame} fixed={fixed} onChange={(notes) => editor.change(new Map([[frame.id, { notes }]]))} />
          <Switch on={!frame.skip} label="Play this slide" testId="slide-plays" onChange={(on) => !fixed && editor.change(new Map([[frame.id, { skip: !on }]]))} />
        </>
      )}
    </li>
  );
}

/** Keeps what the person writes until they leave the field, so that each word is no step of its own. */
function NotesField({ frame, fixed, onChange }: { frame: FrameItem; fixed: boolean; onChange: (notes: string) => void }) {
  const [text, setText] = useState(frame.notes);
  return <textarea rows={4} data-testid="notes-field" aria-label="What you want to say" placeholder="What you want to say" maxLength={MAX_SPEAKER_NOTES} readOnly={fixed} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== frame.notes && onChange(text)} />;
}

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

function Walks({ editor, walks }: { editor: BoardEditor; walks: BoardWalks }) {
  const { readOnly } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const { walks: list, doing, notice } = useSyncExternalStore(walks.state.subscribe, walks.state.get);
  const [title, setTitle] = useState("");
  const [voice, setVoice] = useState(true);
  const [asked, setAsked] = useState<string | null>(null);
  useEffect(() => void walks.load(), [walks]);
  const idle = doing === "nothing";
  const record = async () => {
    await walks.record(title, voice);
    // The panel would cover what the person wants to show.
    if (walks.state.get().doing === "recording") editor.showPanel(null);
  };
  const play = async (walk: Walk) => {
    editor.showPanel(null);
    await walks.play(walk);
    if (walks.state.get().notice) editor.showPanel("present");
  };
  return (
    <>
      {notice && <p role="alert" data-testid="walk-notice">{notice}</p>}
      {list?.length === 0 && <p>Nobody recorded a walk yet.</p>}
      {list && list.length > 0 && (
        <ul className="walk-list">
          {list.map((walk) => (
            <li key={walk.id} className="panel-row" data-testid="walk">
              <button type="button" className="text-button slide-name" data-testid="walk-play" disabled={!idle && doing !== "playing" && doing !== "paused"} title="Play this walk" onClick={() => void play(walk)}>
                {walk.title}
                <small>{walk.author && `${walk.author}, `}{new Date(walk.createdAt).toLocaleDateString(undefined, DAY)}, {clockText(walk.ms)}{walk.hasSound ? "" : ", no sound"}</small>
              </button>
              {walk.mayDelete && !readOnly && (asked === walk.id
                ? <button type="button" className="text-button strong" data-testid="walk-delete-sure" onClick={() => { setAsked(null); void walks.remove(walk); }}>Delete it for everyone</button>
                : <button type="button" className="icon-button" data-testid="walk-delete" aria-label={`Delete ${walk.title}`} title="Delete" onClick={() => setAsked(walk.id)}><Icon name="close" size={18} /></button>)}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <form className="walk-form" onSubmit={(e) => { e.preventDefault(); void record(); }}>
          <label className="panel-field">
            Name of the walk
            <input type="text" data-testid="walk-title" maxLength={MAX_WALK_TITLE} placeholder="A walk through the board" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <Switch on={voice} label="Record my voice" testId="walk-voice" onChange={setVoice} />
          <button type="submit" className="text-button strong" data-testid="walk-record" disabled={!idle}>Record what I show</button>
        </form>
      )}
    </>
  );
}
