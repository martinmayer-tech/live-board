import { MAX_LAYERS, type Layer } from "board-model";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import type { BoardEditor } from "./board-editor.ts";
import { Icon } from "./Icon.tsx";

const MOST_LETTERS = 60;

/** The layers of the board, which everyone sees alike (ADR-0151). */
export function LayersPanel({ editor }: { editor: BoardEditor }) {
  const { panel, layers, readOnly, selected } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const [name, setName] = useState("");
  if (panel !== "layers") return null;
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    editor.addLayer(name);
    setName("");
  };
  const movable = !readOnly && selected.some((item) => !item.locked);
  return (
    <div className="present-panel layers-panel scroll-panel bar" role="group" aria-label="Layers" data-testid="layers-panel" onKeyDown={(e) => e.key === "Escape" && editor.showPanel(null)}>
      <header>
        <strong>Layers</strong>
        <button type="button" className="icon-button" aria-label="Close the panel" title="Close (Escape)" onClick={() => editor.showPanel(null)}><Icon name="close" size={18} /></button>
      </header>
      <p>{layers.length ? "Everyone on the board sees the same layers." : "A layer hides or locks many objects at once, for everyone."}</p>
      {layers.length > 0 && <ul>{layers.map((layer) => <LayerRow key={`${layer.id} ${layer.name}`} editor={editor} layer={layer} movable={movable} readOnly={readOnly} />)}</ul>}
      {movable && selected.some((item) => item.layer) && <button type="button" className="text-button" data-testid="layer-none" onClick={() => editor.toLayer("")}>Take the selection out of its layer</button>}
      {!readOnly && (
        <form className="panel-row" onSubmit={add}>
          <input type="text" aria-label="Name of a new layer" placeholder="Name of a new layer" data-testid="layer-new" maxLength={MOST_LETTERS} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="text-button" data-testid="layer-add" disabled={!name.trim() || layers.length >= MAX_LAYERS}>Add</button>
        </form>
      )}
    </div>
  );
}

function LayerRow({ editor, layer, movable, readOnly }: { editor: BoardEditor; layer: Layer; movable: boolean; readOnly: boolean }) {
  const { id, name, hidden, locked } = layer;
  return (
    <li className={hidden ? "hidden-slide" : undefined} data-testid="layer">
      <div className="panel-row">
        {readOnly ? <span>{name}</span> : (
          <input
            type="text" aria-label={`Name of layer ${name}`} maxLength={MOST_LETTERS} defaultValue={name}
            onBlur={(e) => e.target.value.trim() && e.target.value !== name && editor.changeLayer(id, { name: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        )}
        {!readOnly && <button type="button" className="icon-button" aria-label={`Delete layer ${name}`} title="Delete the layer. Its objects stay" onClick={() => editor.deleteLayer(id)}><Icon name="trash" size={16} /></button>}
      </div>
      <div className="panel-row">
        <button type="button" className="text-button" data-testid="layer-hide" aria-pressed={hidden} aria-label={`Hide ${name}`} disabled={readOnly} onClick={() => editor.changeLayer(id, { hidden: !hidden })}>Hide</button>
        <button type="button" className="text-button" data-testid="layer-lock" aria-pressed={locked} aria-label={`Lock ${name}`} disabled={readOnly} onClick={() => editor.changeLayer(id, { locked: !locked })}>Lock</button>
        {movable && <button type="button" className="text-button" data-testid="layer-take" aria-label={`Put the selection here, in ${name}`} onClick={() => editor.toLayer(id)}>Put the selection here</button>}
      </div>
    </li>
  );
}
