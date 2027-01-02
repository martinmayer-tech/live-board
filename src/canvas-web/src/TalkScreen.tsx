import { useEffect, useRef, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardPictures } from "./board-pictures.ts";
import type { BoardSession } from "./board-session.ts";
import type { Peers } from "./cursors.ts";
import { framesInOrder, frameName, slidePlace } from "./prototype.ts";
import { Light, Slide } from "./Slide.tsx";

interface TalkProps {
  editor: BoardEditor;
  pictures: BoardPictures;
  session: BoardSession;
  peers: Peers;
}

/** The slides of someone who presents to everyone. A person leaves, and comes back while it runs (ADR-0146). */
export function TalkScreen(props: TalkProps) {
  const { talk, watching } = useSyncExternalStore(props.session.state.subscribe, props.session.state.get);
  return talk && watching && props.session.presenter ? <Talk {...props} /> : null;
}

function Talk({ editor, pictures, session, peers }: TalkProps) {
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const { talk } = session.state.get();
  const presenter = session.presenter;
  const at = useSyncExternalStore((run) => peers.subscribe(run), () => peers.all.get(talk?.by ?? 0)?.cursor ?? null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.focus();
  }, []);
  const frames = framesInOrder(items);
  const frame = frames.find(({ id }) => id === talk?.frame);
  return (
    <dialog ref={dialog} className="player" tabIndex={-1} aria-label={`${presenter?.name} presents`} data-testid="talk-screen" onClose={() => session.watch(false)}>
      {frame ? (
        <Slide key={frame.id} items={items} frame={frame} pictures={pictures}>{at && <Light at={at} frame={frame} />}</Slide>
      ) : <p role="status">This slide is no longer on the board.</p>}
      <div className="player-bar bar" role="toolbar" aria-label="Talk">
        <span className="player-place" role="status" data-testid="talk-place"><strong>{presenter?.name}</strong> presents{frame && `: ${frameName(frame)} (${slidePlace(frames, frame)})`}</span>
        <button type="button" className="text-button" data-testid="talk-leave" title="Leave (Escape)" onClick={() => session.watch(false)}>Leave</button>
      </div>
    </dialog>
  );
}
