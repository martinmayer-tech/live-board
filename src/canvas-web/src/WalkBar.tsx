import { MAX_WALK_MS } from "board-model";
import { useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { clockText, elapsedText } from "./board-session.ts";
import type { BoardWalks } from "./board-walks.ts";
import { Icon } from "./Icon.tsx";

/** The controls while a walk records or plays (ADR-0146). */
export function WalkBar({ walks, editor }: { walks: BoardWalks; editor: BoardEditor }) {
  const { doing, at, walk, hears } = useSyncExternalStore(walks.state.subscribe, walks.state.get);
  if (walk) {
    const playing = doing === "playing";
    return (
      <div className="walk-bar bar" role="group" aria-label={`Walk: ${walk.title}`} data-testid="walk-bar">
        <button type="button" className="icon-button" data-testid="walk-pause" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause" : "Play"} disabled={doing === "starting"} onClick={() => (playing ? walks.pause() : walks.resume())}>
          <Icon name={playing ? "pause" : "play"} />
        </button>
        <span className="walk-name">{walk.title}{walk.author && `, by ${walk.author}`}</span>
        <input type="range" data-testid="walk-place" aria-label="Place in the walk" aria-valuetext={`${elapsedText(at)} of ${clockText(walk.ms)}`} min={0} max={walk.ms} step={1000} value={at} onChange={(e) => walks.seek(Number(e.target.value))} />
        <span className="clock">{elapsedText(at)} / {clockText(walk.ms)}</span>
        <button type="button" className="icon-button" data-testid="walk-close" aria-label="Close the walk" title="Close the walk" onClick={() => walks.close()}><Icon name="close" /></button>
      </div>
    );
  }
  if (doing === "nothing") return null;
  if (doing === "saving") return <div className="walk-bar bar" role="status" data-testid="walk-bar">Keeping the walk</div>;
  return (
    <div className="walk-bar bar" role="group" aria-label="Recording" data-testid="walk-bar">
      <span className="recording-dot" aria-hidden="true" />
      <span role="status">{doing === "starting" ? "Allow the microphone" : hears ? "Recording what you show and say" : "Recording what you show"}</span>
      <span className="clock">{elapsedText(at)} / {clockText(MAX_WALK_MS)}</span>
      <button type="button" className="text-button strong" data-testid="walk-finish" disabled={doing !== "recording"} onClick={() => void walks.finish().then(() => editor.showPanel("present"))}>Finish</button>
      <button type="button" className="text-button" data-testid="walk-drop" onClick={() => walks.drop()}>Throw away</button>
    </div>
  );
}
