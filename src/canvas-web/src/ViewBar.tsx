import { useState, useSyncExternalStore } from "react";
import { Icon } from "./Icon.tsx";
import { Player } from "./Player.tsx";
import { isFrame } from "./prototype.ts";
import { ShareMenu, type ShareProps } from "./ShareMenu.tsx";

/** Undo, redo, search, reactions, the map, and zoom, at the bottom right. */
export function ViewBar({ editor, pictures, snapshot, name, onCopy }: ShareProps) {
  const { zoom, canUndo, canRedo, readOnly, panel, map } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const playable = useSyncExternalStore(editor.shown.subscribe, () => editor.shown.get().items.some(isFrame));
  const [playing, setPlaying] = useState(false);
  return (
    <div className="view-bar bar" role="toolbar" aria-label="Undo, find, and zoom" onClick={editor.focusAfterPointer}>
      {!readOnly && (
        <>
          <button type="button" className="icon-button" data-testid="undo" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => editor.undo()}>
            <Icon name="undo" />
          </button>
          <button type="button" className="icon-button" data-testid="redo" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => editor.redo()}>
            <Icon name="redo" />
          </button>
          <span className="bar-line" />
        </>
      )}
      <button type="button" className="icon-button" data-testid="find" aria-label="Find on the board" aria-expanded={panel === "find"} title="Find (Ctrl+F)" onClick={() => editor.showPanel(panel === "find" ? null : "find")}>
        <Icon name="find" />
      </button>
      <button type="button" className="icon-button" data-testid="talk" aria-label="Say or react" aria-expanded={panel === "talk"} title="Say or react (/)" onClick={() => editor.showPanel(panel === "talk" ? null : "talk")}>
        <Icon name="react" />
      </button>
      <span className="bar-line" />
      <button type="button" className="icon-button" data-testid="map" aria-label="Small map" aria-pressed={map} title="Small map (3)" onClick={() => editor.showMap(!map)}>
        <Icon name="map" />
      </button>
      <button type="button" className="icon-button wide-only" aria-label="Zoom out" title="Zoom out (-)" onClick={() => editor.zoomBy(-2)}>
        <Icon name="minus" />
      </button>
      <button type="button" className="text-button" data-testid="zoom-level" aria-label={`Zoom ${Math.round(zoom * 100)}%. Go back to 100%`} title="Back to 100% (0)" onClick={() => editor.zoomReset()}>
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" className="icon-button wide-only" aria-label="Zoom in" title="Zoom in (+)" onClick={() => editor.zoomBy(2)}>
        <Icon name="plus" />
      </button>
      <button type="button" className="icon-button" data-testid="zoom-fit" aria-label="Show the whole board" title="Show the whole board (1)" onClick={() => editor.zoomFit()}>
        <Icon name="fit" />
      </button>
      {playable && (
        <button type="button" className="icon-button" data-testid="play" aria-label="Play the frames" aria-haspopup="dialog" title="Play the frames" onClick={() => setPlaying(true)}>
          <Icon name="play" />
        </button>
      )}
      <button type="button" className="icon-button wide-only" data-testid="keys" aria-label="Keys" aria-haspopup="dialog" aria-keyshortcuts="?" title="Keys (?)" onClick={() => editor.showHelp(true)}>
        <Icon name="keyboard" />
      </button>
      <ShareMenu editor={editor} pictures={pictures} snapshot={snapshot} name={name} onCopy={onCopy} />
      {playing && <Player editor={editor} pictures={pictures} onClose={() => setPlaying(false)} />}
    </div>
  );
}
