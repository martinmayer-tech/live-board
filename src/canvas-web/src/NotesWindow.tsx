import type { BoardItem } from "board-model";
import { useEffect, useEffectEvent, useState } from "react";
import { createPortal } from "react-dom";
import type { BoardPictures } from "./board-pictures.ts";
import { elapsedText } from "./board-session.ts";
import type { FrameItem } from "./item-shape.ts";
import { frameName } from "./prototype.ts";
import { Slide } from "./Slide.tsx";

export interface NotesProps {
  frame: FrameItem;
  next: FrameItem | undefined;
  items: readonly BoardItem[];
  pictures: BoardPictures;
  /** When the talk began. */
  began: number;
  place: string;
}

/** What a speaker reads: the notes of the slide, the next slide, and the time. */
export function SpeakerView({ frame, next, items, pictures, began, place }: NotesProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  return (
    <main className="speaker" data-testid="speaker">
      <header>
        <h1>{frameName(frame)} ({place})</h1>
        <span role="timer" aria-label="Time since the start" className="clock">{elapsedText(now - began)}</span>
      </header>
      <p className="speaker-notes" data-testid="speaker-notes">{frame.notes || "This slide has no notes."}</p>
      <section aria-label="Next slide">
        <h2>{next ? `Next: ${frameName(next)}` : "This is the last slide."}</h2>
        {next && <Slide items={items} frame={next} pictures={pictures} className="speaker-next" />}
      </section>
    </main>
  );
}

/** Opens a window of its own for the notes, so that a room sees the slides alone (ADR-0146). */
export function NotesWindow({ onKeyDown, onClose, ...props }: NotesProps & { onKeyDown: (e: React.KeyboardEvent) => void; onClose: (why: "blocked" | "closed") => void }) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  const closed = useEffectEvent(onClose);
  useEffect(() => {
    const own = window.open("", "", "popup,width=720,height=640");
    if (!own) return closed("blocked");
    own.document.title = "Notes";
    own.document.documentElement.lang = document.documentElement.lang;
    for (const sheet of document.querySelectorAll<HTMLElement>("link[rel=stylesheet], style")) own.document.head.append(own.document.importNode(sheet, true));
    // A copied link has an address without a host, and the new page has none to add.
    for (const link of own.document.querySelectorAll("link")) link.href = new URL(link.getAttribute("href") as string, location.href).href;
    // The window opens in the effect, so that an unmount closes it. The page then draws into it.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one update per window
    setBody(own.document.body);
    // The window tells nobody about its end in every browser, so the page looks.
    const watch = setInterval(() => own.closed && closed("closed"), 500);
    return () => {
      clearInterval(watch);
      own.close();
    };
  }, []);
  return body && createPortal(<div className="speaker-page" tabIndex={-1} ref={(element) => element?.focus()} onKeyDown={onKeyDown}><SpeakerView {...props} /></div>, body);
}
