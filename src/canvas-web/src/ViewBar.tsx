import { useSyncExternalStore } from "react";
import { Icon } from "./Icon.tsx";
import { tasksOf } from "./plan-view.ts";
import { Player, type Stage } from "./Player.tsx";
import { isFrame } from "./prototype.ts";
import { ShareMenu, type ShareProps } from "./ShareMenu.tsx";

/** Undo, redo, search, reactions, the map, and zoom, at the bottom right. */
export function ViewBar({ editor, stage, ...files }: ShareProps & { stage?: Stage }) {
  const { zoom, canUndo, canRedo, readOnly, panel, map, dialog } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const playable = useSyncExternalStore(editor.shown.subscribe, () => editor.shown.get().items.some(isFrame));
  const plannable = useSyncExternalStore(editor.shown.subscribe, () => tasksOf(editor.shown.get().items).length > 0);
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
      <button type="button" className="icon-button wide-only" data-testid="commands" aria-label="Actions" aria-haspopup="dialog" aria-keyshortcuts="Control+K" title="Actions, objects, and boards (Ctrl+K)" onClick={() => editor.showPanel("commands")}>
        <Icon name="command" />
      </button>
      <button type="button" className="icon-button" data-testid="talk" aria-label="Say or react" aria-expanded={panel === "talk"} title="Say or react (/)" onClick={() => editor.showPanel(panel === "talk" ? null : "talk")}>
        <Icon name="react" />
      </button>
      <span className="bar-line" />
      <button type="button" className="icon-button" data-testid="map" aria-label="Small map" aria-pressed={map} title="Small map (3)" onClick={() => editor.showMap(!map)}>
        <Icon name="map" />
      </button>
      <button type="button" className="icon-button wide-only" data-testid="layers" aria-label="Layers" aria-expanded={panel === "layers"} title="Layers" onClick={() => editor.showPanel(panel === "layers" ? null : "layers")}>
        <Icon name="layers" />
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
        <button type="button" className="icon-button" data-testid="play" aria-label="Play the frames" aria-haspopup="dialog" title="Play the frames" onClick={() => editor.showDialog("play")}>
          <Icon name="play" />
        </button>
      )}
      {plannable && (
        <button type="button" className="icon-button" data-testid="plan" aria-label="Plan of all tasks" aria-haspopup="dialog" title="Plan of all tasks" onClick={() => editor.showPlan("lanes")}>
          <Icon name="plan" />
        </button>
      )}
      <button type="button" className="icon-button" data-testid="present" aria-label="Slides and walks" aria-expanded={panel === "present"} title="Slides and walks" onClick={() => editor.showPanel(panel === "present" ? null : "present")}>
        <Icon name="slides" />
      </button>
      <button type="button" className="icon-button wide-only" data-testid="keys" aria-label="Keys and colours" aria-haspopup="dialog" aria-keyshortcuts="?" title="Keys and colours (?)" onClick={() => editor.showHelp(true)}>
        <Icon name="keyboard" />
      </button>
      <ShareMenu editor={editor} {...files} />
      {dialog === "play" && <Player editor={editor} stage={stage} pictures={files.pictures} onClose={() => editor.showDialog(null)} />}
    </div>
  );
}
