import { NO_PAINT, SHAPES, type BoardItem, type ItemPatch, type ShapeName } from "board-model";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardState } from "./board-state.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { FONT_SIZES, NOTE_COLOURS, PAINTS, allHave, fillPatch, sharedValue } from "./style-fields.ts";
import { SHAPE_LABELS, ShapeIcon } from "./ToolRail.tsx";

interface ActionProps {
  icon: IconName;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  testId?: string;
}

function Action({ icon, label, onClick, pressed, testId }: ActionProps) {
  return (
    <button type="button" className="icon-button" data-testid={testId} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
      <Icon name={icon} size={18} />
    </button>
  );
}

type SwatchesProps = { label: string; colours: readonly [string, string][]; value: unknown; none?: boolean; onPick: (colour: string) => void };

function Swatches({ label, colours, value, none, onPick }: SwatchesProps) {
  const all: readonly [string, string][] = none ? [[NO_PAINT, "None"], ...colours] : colours;
  return (
    <div className="swatches" role="group" aria-label={label}>
      {all.map(([colour, name]) => (
        <button key={colour} type="button" className={colour === NO_PAINT ? "swatch swatch-none" : "swatch"} style={colour === NO_PAINT ? undefined : { background: colour }} aria-label={name} title={name} aria-pressed={value === colour} onClick={() => onPick(colour)} />
      ))}
    </div>
  );
}

type Panel = "colour" | "line" | "letters" | "shape" | "arrange";

function PanelBody({ panel, items, editor }: { panel: Panel; items: readonly BoardItem[]; editor: BoardEditor }): ReactNode {
  const set = (patch: ItemPatch) => editor.style(patch);
  if (panel === "colour") {
    return allHave(items, "colour") ? (
      <Swatches label="Note colour" colours={NOTE_COLOURS} value={sharedValue(items, "colour")} onPick={(colour) => set({ colour })} />
    ) : (
      <Swatches label="Fill" colours={PAINTS} none value={sharedValue(items, "fill")} onPick={(fill) => set(fillPatch(fill))} />
    );
  }
  if (panel === "line") {
    return (
      <>
        <Swatches label="Line colour" colours={PAINTS} none={allHave(items, "fill")} value={sharedValue(items, "stroke")} onPick={(stroke) => set({ stroke })} />
        <div className="panel-row" role="group" aria-label="Line width">
          {[1, 2, 4, 8].map((strokeWidth) => (
            <button key={strokeWidth} type="button" className="text-button" aria-pressed={sharedValue(items, "strokeWidth") === strokeWidth} onClick={() => set({ strokeWidth })}>
              {strokeWidth} px
            </button>
          ))}
          <button type="button" className="text-button" aria-pressed={sharedValue(items, "dashed") === true} onClick={() => set({ dashed: sharedValue(items, "dashed") !== true })}>
            Dashed
          </button>
        </div>
      </>
    );
  }
  if (panel === "letters") {
    return (
      <>
        <div className="panel-row" role="group" aria-label="Text size">
          {FONT_SIZES.map(([fontSize, name]) => (
            <button key={fontSize} type="button" className="text-button" title={name} aria-label={name} aria-pressed={sharedValue(items, "fontSize") === fontSize} onClick={() => set({ fontSize })}>
              {fontSize}
            </button>
          ))}
        </div>
        {allHave(items, "textColour") && (
          <Swatches label="Text colour" colours={PAINTS} value={sharedValue(items, "textColour")} onPick={(textColour) => set({ textColour })} />
        )}
      </>
    );
  }
  if (panel === "shape") {
    return (
      <div className="shape-grid" role="group" aria-label="Shape">
        {SHAPES.map((shape: ShapeName) => (
          <button key={shape} type="button" className="icon-button" aria-label={SHAPE_LABELS[shape]} title={SHAPE_LABELS[shape]} aria-pressed={sharedValue(items, "shape") === shape} onClick={() => set({ shape })}>
            <ShapeIcon shape={shape} />
          </button>
        ))}
      </div>
    );
  }
  return (
    <>
      {items.length > 1 && (
        <div className="panel-row" role="group" aria-label="Line up">
          <Action icon="alignLeft" label="Align left" testId="align-left" onClick={() => editor.align("left")} />
          <Action icon="alignCentre" label="Align centres" onClick={() => editor.align("centre")} />
          <Action icon="alignRight" label="Align right" onClick={() => editor.align("right")} />
          <Action icon="alignTop" label="Align top" testId="align-top" onClick={() => editor.align("top")} />
          <Action icon="alignMiddle" label="Align middles" onClick={() => editor.align("middle")} />
          <Action icon="alignBottom" label="Align bottom" onClick={() => editor.align("bottom")} />
          <Action icon="spreadX" label="Space evenly across" onClick={() => editor.spread("x")} />
          <Action icon="spreadY" label="Space evenly down" onClick={() => editor.spread("y")} />
          <Action icon="tidy" label="Tidy into a grid" testId="tidy" onClick={() => editor.tidy()} />
        </div>
      )}
      <div className="panel-row" role="group" aria-label="Order and group">
        <Action icon="front" label="Bring to front" onClick={() => editor.order("front")} />
        <Action icon="back" label="Send to back" onClick={() => editor.order("back")} />
        {items.length > 1 && <Action icon="group" label="Group (Ctrl+G)" testId="group" onClick={() => editor.group()} />}
        {items.some((item) => item.group) && <Action icon="ungroup" label="Ungroup (Ctrl+Shift+G)" onClick={() => editor.ungroup()} />}
      </div>
    </>
  );
}

const BAR_GAP = 14;
const BAR_HEIGHT = 48;
const TOP_BAR = 64;

/** Above the selection, or below it where the top bar would cover it. */
function barPlace(box: NonNullable<BoardState["selectionBox"]>): { left: number; top: number } {
  const above = box.top - BAR_GAP - BAR_HEIGHT;
  const below = Math.min(box.top + box.height + BAR_GAP, window.innerHeight - 2 * BAR_HEIGHT);
  return {
    left: Math.max(260, Math.min(window.innerWidth - 260, box.left + box.width / 2)),
    top: above >= TOP_BAR ? above : Math.max(TOP_BAR, below),
  };
}

/** The controls for the selected items. It shows only what every one of them has. */
export function StyleBar({ editor }: { editor: BoardEditor }) {
  const { selected, selectionBox } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const [open, setOpen] = useState<Panel | null>(null);
  if (!selectionBox || selected.length === 0) return null;
  const locked = selected.every((item) => item.locked);
  const panels: [Panel, string, ReactNode, boolean][] = [
    ["shape", "Shape", <Icon key="i" name="shapes" size={18} />, allHave(selected, "shape")],
    ["colour", "Colour", <Dot key="i" colour={sharedValue(selected, "colour") ?? sharedValue(selected, "fill")} />, allHave(selected, "colour") || allHave(selected, "fill")],
    ["line", "Line", <Dot key="i" ring colour={sharedValue(selected, "stroke")} />, allHave(selected, "stroke")],
    ["letters", "Text size and colour", <Icon key="i" name="text" size={18} />, allHave(selected, "fontSize")],
    ["arrange", "Arrange", <Icon key="i" name="arrange" size={18} />, true],
  ];
  const shown = panels.filter(([, , , fits]) => fits && !locked);
  const panel = shown.find(([name]) => name === open)?.[0];
  const place = barPlace(selectionBox);
  // In the lower half of the window, a panel opens upwards.
  const up = place.top > window.innerHeight / 2;
  return (
    <div className={up ? "style-bar bar up" : "style-bar bar"} role="toolbar" aria-label="Selected items" data-testid="style-bar" style={place}>
      {shown.map(([name, label, icon]) => (
        <button key={name} type="button" className="icon-button" data-testid={`style-${name}`} aria-label={label} title={label} aria-expanded={panel === name} onClick={() => setOpen(panel === name ? null : name)}>
          {icon}
        </button>
      ))}
      {!locked && allHave(selected, "bold") && (
        <>
          <Action icon="bold" label="Bold" pressed={sharedValue(selected, "bold") === true} onClick={() => editor.style({ bold: sharedValue(selected, "bold") !== true })} />
          {(["left", "center", "right"] as const).map((align) => (
            <Action key={align} icon={align} label={`Text ${align === "center" ? "centre" : align}`} pressed={sharedValue(selected, "align") === align} onClick={() => editor.style({ align })} />
          ))}
        </>
      )}
      <span className="bar-line" />
      <Action icon={locked ? "unlock" : "lock"} label={locked ? "Unlock" : "Lock"} testId="lock" onClick={() => editor.lock(!locked)} />
      <Action icon="copy" label="Duplicate (Ctrl+D)" testId="duplicate" onClick={() => editor.duplicate()} />
      {!locked && <Action icon="trash" label={selected.length > 1 ? `Delete ${selected.length} items` : `Delete ${selected[0]?.kind}`} testId="note-delete" onClick={() => editor.deleteSelected()} />}
      {panel && (
        <div className="style-panel bar" data-testid={`panel-${panel}`}>
          <PanelBody panel={panel} items={selected} editor={editor} />
        </div>
      )}
    </div>
  );
}

function Dot({ colour, ring }: { colour: unknown; ring?: boolean }) {
  const paint = typeof colour === "string" && colour !== NO_PAINT ? colour : "transparent";
  return <span className="dot" style={ring ? { borderColor: paint, borderWidth: 3 } : { background: paint }} />;
}
