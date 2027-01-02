import { LANGUAGES, LINE_HEADS, MAX_ALT_LENGTH, NO_PAINT, ROUTES, type BoardItem, type ItemPatch, type LineHead } from "board-model";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardState } from "./board-state.ts";
import { headParts } from "./connector-line.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { isBox } from "./item-shape.ts";
import { frameName, framesInOrder } from "./prototype.ts";
import { FONT_SIZES, NOTE_COLOURS, PAINTS, allHave, fillPatch, sharedValue } from "./style-fields.ts";
import { LanesPanel } from "./LanesPanel.tsx";
import { NotePanel, WebLinks, linksOf } from "./NotePanel.tsx";
import { TablePanel } from "./TablePanel.tsx";
import { TaskPanel } from "./TaskPanel.tsx";
import { Swatches } from "./Swatches.tsx";
import { ShapeChoices } from "./ShapeChoices.tsx";
import { LANGUAGE_NAMES } from "./code-layout.ts";
import { playerOf } from "./known-players.ts";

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

const HEAD_LABELS: Record<LineHead, string> = { none: "None", arrow: "Arrow", triangle: "Triangle", circle: "Circle", diamond: "Diamond", bar: "One", many: "Many", hollowTriangle: "Hollow triangle", hollowDiamond: "Hollow diamond" };
const ROUTE_LABELS = { elbow: "Right angles", straight: "Straight", curved: "Curved" } as const;

/** A short line with one head, drawn as the board draws it. */
function HeadIcon({ head, flip }: { head: LineHead; flip: boolean }) {
  const parts = headParts(head, { x: 22, y: 10 }, { x: 2, y: 10 }, 10);
  return (
    <svg width="24" height="20" viewBox="0 0 24 20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" style={flip ? { transform: "scaleX(-1)" } : undefined} aria-hidden="true">
      <path d="M2 10h20" />
      {parts.map(({ points, closed, hollow }, i) => {
        const path = points.map(({ x, y }) => `${x},${y}`).join(" ");
        return closed ? <polygon key={i} points={path} fill={hollow ? "var(--surface)" : "currentColor"} /> : <polyline key={i} points={path} fill="none" />;
      })}
    </svg>
  );
}

type Panel = "code" | "task" | "table" | "alt" | "note" | "web" | "link" | "ends" | "lanes" | "colour" | "line" | "letters" | "shape" | "arrange";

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
        {allHave(items, "strokeWidth") && <div className="panel-row" role="group" aria-label="Line width">
          {[1, 2, 4, 8].map((strokeWidth) => (
            <button key={strokeWidth} type="button" className="text-button" aria-pressed={sharedValue(items, "strokeWidth") === strokeWidth} onClick={() => set({ strokeWidth })}>
              {strokeWidth} px
            </button>
          ))}
          {allHave(items, "dashed") && (
            <button type="button" className="text-button" aria-pressed={sharedValue(items, "dashed") === true} onClick={() => set({ dashed: sharedValue(items, "dashed") !== true })}>
              Dashed
            </button>
          )}
        </div>}
      </>
    );
  }
  if (panel === "link") {
    const links = new Set(items.flatMap((item) => ("link" in item && item.link ? [item.link] : [])));
    const chosen = links.size > 1 ? undefined : ([...links][0] ?? "");
    const frames = framesInOrder(editor.shown.get().items);
    return (
      <div className="link-list" role="group" aria-label="Opens">
        {frames.length === 0 && <p>Add a frame first. This object can then open it.</p>}
        {frames.length > 0 && <button type="button" className="text-button" aria-pressed={chosen === ""} onClick={() => editor.link("")}>No link</button>}
        {frames.map((frame) => (
          <button key={frame.id} type="button" className="text-button" data-testid="link-frame" aria-pressed={chosen === frame.id} onClick={() => editor.link(frame.id)}>
            {frameName(frame)}
          </button>
        ))}
      </div>
    );
  }
  if (panel === "code") {
    const dark = sharedValue(items, "dark") === true;
    return (
      <div className="panel-row">
        <select aria-label="Language" data-testid="code-language" value={(sharedValue(items, "language") as string | undefined) ?? ""} onChange={(e) => set({ language: e.target.value })}>
          {sharedValue(items, "language") === undefined && <option value="" disabled>Several</option>}
          {LANGUAGES.map((language) => <option key={language} value={language}>{LANGUAGE_NAMES[language]}</option>)}
        </select>
        <button type="button" className="text-button" data-testid="code-dark" aria-pressed={dark} onClick={() => set({ dark: !dark })}>Dark</button>
      </div>
    );
  }
  if (panel === "task") return <TaskPanel editor={editor} items={items} />;
  if (panel === "table") return <TablePanel editor={editor} item={items[0]} />;
  if (panel === "note") return <NotePanel editor={editor} items={items} />;
  if (panel === "web") return <WebLinks item={items[0]} />;
  if (panel === "alt") {
    return (
      <label className="alt-field">
        What the picture shows
        <textarea key={items[0]?.id} data-testid="alt-text" rows={3} maxLength={MAX_ALT_LENGTH} defaultValue={sharedValue(items, "alt") as string | undefined} onBlur={(e) => set({ alt: e.target.value.trim() })} />
      </label>
    );
  }
  if (panel === "ends") {
    return (
      <>
        <div className="panel-row" role="group" aria-label="Route">
          {ROUTES.map((route) => (
            <Action key={route} icon={route} label={ROUTE_LABELS[route]} testId={`route-${route}`} pressed={sharedValue(items, "route") === route} onClick={() => set({ route })} />
          ))}
        </div>
        {(["startHead", "endHead"] as const).map((field) => (
          <div key={field} className="panel-row" role="group" aria-label={field === "startHead" ? "Start" : "End"}>
            {LINE_HEADS.map((head) => (
              <button key={head} type="button" className="icon-button" data-testid={`${field}-${head}`} aria-label={HEAD_LABELS[head]} title={HEAD_LABELS[head]} aria-pressed={sharedValue(items, field) === head} onClick={() => set({ [field]: head })}>
                <HeadIcon head={head} flip={field === "startHead"} />
              </button>
            ))}
          </div>
        ))}
        <div className="panel-row" role="group" aria-label="The way of the line">
          <button type="button" className="text-button" data-testid="jumps" aria-pressed={sharedValue(items, "jumps") === true} onClick={() => set({ jumps: sharedValue(items, "jumps") !== true })}>Jump over lines</button>
          {items.some((item) => item.kind === "connector" && item.bends) && <button type="button" className="text-button" data-testid="no-bends" onClick={() => editor.change(new Map(items.map((item) => [item.id, { bends: "" }])))}>Take out the bends</button>}
        </div>
      </>
    );
  }
  if (panel === "lanes" && items[0]?.kind === "frame") return <LanesPanel frame={items[0]} onChange={(patch) => editor.change(new Map([[(items[0] as BoardItem).id, patch]]))} />;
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
      <div className="shape-panel scroll-panel" role="group" aria-label="Shape">
        <ShapeChoices value={sharedValue(items, "shape")} onPick={(shape) => set({ shape })} />
      </div>
    );
  }
  const notes = items.filter((item) => item.kind === "note" && !item.locked) as Extract<BoardItem, { kind: "note" }>[];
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
      {editor.linkedBoxes().length > 1 && (
        <div className="panel-row" role="group" aria-label="Lay out along the connectors">
          <Action icon="layDown" label="Lay out downwards" testId="lay-down" onClick={() => editor.layOut("down")} />
          <Action icon="layRight" label="Lay out to the right" testId="lay-right" onClick={() => editor.layOut("right")} />
          <Action icon="layMap" label="Lay out as a mind map" testId="lay-map" onClick={() => editor.layOut("map")} />
        </div>
      )}
      {notes.length > 1 && (
        <div className="panel-row" role="group" aria-label="Sort notes by" data-testid="sort-notes">
          <span>Sort by</span>
          <button type="button" className="text-button" onClick={() => editor.sort("colour")}>Colour</button>
          {notes.some((note) => note.tags) && <button type="button" className="text-button" onClick={() => editor.sort("tag")}>Tag</button>}
          {notes.some((note) => note.author) && <button type="button" className="text-button" onClick={() => editor.sort("writer")}>Writer</button>}
          {notes.some((note) => editor.votes.has(note.id)) && <button type="button" className="text-button" onClick={() => editor.sort("votes")}>Votes</button>}
        </div>
      )}
      <div className="panel-row" role="group" aria-label="Order and group">
        <Action icon="front" label="Bring to front" onClick={() => editor.order("front")} />
        <Action icon="back" label="Send to back" onClick={() => editor.order("back")} />
        {items.filter(isBox).length > 1 && <Action icon="connect" label="Connect in order" testId="connect" onClick={() => editor.connect()} />}
        {items.length > 1 && <Action icon="group" label="Group (Ctrl+G)" testId="group" onClick={() => editor.group()} />}
        {items.some((item) => item.group) && <Action icon="ungroup" label="Ungroup (Ctrl+Shift+G)" onClick={() => editor.ungroup()} />}
      </div>
    </>
  );
}

/** Clears the connector dots above and below the outline. */
const BAR_GAP = 34;
const BAR_HEIGHT = 48;
const TOP_BAR = 64;
const TABLE_PANEL_HEIGHT = 200;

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
  const { selected, selectionBox, plan } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  // The plan shows its own panel for the chosen tasks.
  if (plan || !selectionBox || selected.length === 0) return null;
  // A new selection gets a new bar, so an open panel never covers the next thing that a person picks.
  return <Bar key={selected.map((item) => item.id).join()} editor={editor} selected={selected} selectionBox={selectionBox} />;
}

type BarProps = { editor: BoardEditor; selected: readonly BoardItem[]; selectionBox: NonNullable<BoardState["selectionBox"]> };

function Bar({ editor, selected, selectionBox }: BarProps) {
  const [open, setOpen] = useState<Panel | null>(null);
  const locked = selected.every((item) => item.locked);
  const panels: [Panel, string, ReactNode, boolean][] = [
    ["code", "Language and ground", <Icon key="i" name="code" size={18} />, selected.every((item) => item.kind === "code")],
    ["task", "Status, person, days, and steps", <Icon key="i" name="card" size={18} />, selected.every((item) => item.kind === "card")],
    ["table", "Rows and columns", <Icon key="i" name="table" size={18} />, selected.length === 1 && selected[0]?.kind === "table"],
    ["shape", "Shape", <Icon key="i" name="shapes" size={18} />, allHave(selected, "shape")],
    ["ends", "Route and ends", <Icon key="i" name="connector" size={18} />, allHave(selected, "route")],
    ["lanes", "Lanes", <Icon key="i" name="lanes" size={18} />, selected.length === 1 && selected[0]?.kind === "frame"],
    ["colour", "Colour", <Dot key="i" colour={sharedValue(selected, "colour") ?? sharedValue(selected, "fill")} />, allHave(selected, "colour") || allHave(selected, "fill")],
    ["line", "Line", <Dot key="i" ring colour={sharedValue(selected, "stroke")} />, allHave(selected, "stroke")],
    ["letters", allHave(selected, "textColour") ? "Text size and colour" : "Text size", <Icon key="i" name="text" size={18} />, allHave(selected, "fontSize")],
    ["note", "Tags and writer", <Icon key="i" name="tag" size={18} />, selected.every((item) => item.kind === "note")],
    ["web", "Links in the text", <Icon key="i" name="web" size={18} />, selected.length === 1 && linksOf(selected[0]).length > 0],
    ["alt", "Describe the picture", <Icon key="i" name="describe" size={18} />, allHave(selected, "alt")],
    ["link", "Link to a frame", <Icon key="i" name="link" size={18} />, allHave(selected, "link")],
    ["arrange", "Arrange", <Icon key="i" name="arrange" size={18} />, true],
  ];
  const shown = panels.filter(([name, , , fits]) => fits && (!locked || name === "web"));
  const panel = shown.find(([name]) => name === open)?.[0];
  const place = barPlace(selectionBox);
  // In the lower half of the window, a panel opens upwards. The rows and columns stay in sight where there is room.
  const up = place.top > window.innerHeight / 2 || (panel === "table" && place.top > TABLE_PANEL_HEIGHT && place.top < selectionBox.top);
  return (
    <div className={up ? "style-bar bar up" : "style-bar bar"} role="toolbar" aria-label="Selected items" data-testid="style-bar" style={place} onClick={editor.focusAfterPointer}>
      {shown.map(([name, label, icon]) => (
        <button key={name} type="button" className="icon-button" data-testid={`style-${name}`} aria-label={label} title={label} aria-expanded={panel === name} onClick={() => setOpen(panel === name ? null : name)}>
          {icon}
        </button>
      ))}
      {!locked && allHave(selected, "bold") && (
        <>
          <Action icon="bold" label="Bold" pressed={sharedValue(selected, "bold") === true} onClick={() => editor.style({ bold: sharedValue(selected, "bold") !== true })} />
          {selected.every(isBox) && (["left", "center", "right"] as const).map((align) => (
            <Action key={align} icon={align} label={`Text ${align === "center" ? "centre" : align}`} pressed={sharedValue(selected, "align") === align} onClick={() => editor.style({ align })} />
          ))}
        </>
      )}
      {selected.every((item) => item.kind === "doc") && (
        <>
          {selected.length === 1 && <Action icon="doc" label="Open the document" testId="open-doc" onClick={() => editor.openText(selected[0]?.id ?? "")} />}
          {!locked && <Action icon="tall" label="Show the whole text" testId="fit-doc" onClick={() => editor.fitDocs()} />}
        </>
      )}
      {selected.length === 1 && selected[0] && <MediaActions item={selected[0]} editor={editor} locked={locked} />}
      <span className="bar-line" />
      <Action icon={locked ? "unlock" : "lock"} label={locked ? "Unlock" : "Lock"} testId="lock" onClick={() => editor.lock(!locked)} />
      {selected.length === 1 && selected[0] && editor.linkTo && <CopyLink link={editor.linkTo(selected[0].id)} />}
      <Action icon="copy" label="Duplicate (Ctrl+D)" testId="duplicate" onClick={() => editor.duplicate()} />
      {!locked && <Action icon="trash" label={selected.length > 1 ? `Delete ${selected.length} items` : `Delete ${selected[0] && ({ image: "picture", card: "task", doc: "document", web: "web page", media: "file" } as Partial<Record<BoardItem["kind"], string>>)[selected[0].kind] || selected[0]?.kind}`} testId="note-delete" onClick={() => editor.deleteSelected()} />}
      {panel && (
        <div className="style-panel bar" data-testid={`panel-${panel}`}>
          <PanelBody panel={panel} items={selected} editor={editor} />
        </div>
      )}
    </div>
  );
}

/** What a person can do with one picture, web page, video, or sound (ADR-0153). */
function MediaActions({ item, editor, locked }: { item: BoardItem; editor: BoardEditor; locked: boolean }) {
  if (item.kind === "image") return locked ? null : <Action icon="crop" label="Crop the picture" testId="crop" onClick={() => editor.showDialog("crop")} />;
  const plays = item.kind === "media" || (item.kind === "web" && playerOf(item.url) !== undefined);
  return (
    <>
      {plays && <Action icon="play" label="Play beside the board" testId="play-media" onClick={() => editor.openMedia(item)} />}
      {item.kind === "web" && item.url && <a className="icon-button" data-testid="open-page" href={item.url} target="_blank" rel="noopener noreferrer" aria-label="Open the page" title={`Open ${item.url}`}><Icon name="web" size={18} /></a>}
      {item.kind === "web" && !locked && <Action icon="history" label="Read the page again" testId="read-page" onClick={() => editor.onWebLink?.(item.id, item.url)} />}
    </>
  );
}

/** Copies the address of one object (ADR-0148). */
function CopyLink({ link }: { link: string }) {
  const [said, setSaid] = useState("");
  const copy = () => void navigator.clipboard.writeText(link).then(() => setSaid("Link copied"), () => setSaid("The browser didn't allow the copy"));
  return (
    <>
      <Action icon="share" label="Copy a link to this object" testId="copy-place" onClick={copy} />
      <span role="status" className="bar-note">{said}</span>
    </>
  );
}

function Dot({ colour, ring }: { colour: unknown; ring?: boolean }) {
  const paint = typeof colour === "string" && colour !== NO_PAINT ? colour : "transparent";
  return <span className="dot" style={ring ? { borderColor: paint, borderWidth: 3 } : { background: paint }} />;
}
