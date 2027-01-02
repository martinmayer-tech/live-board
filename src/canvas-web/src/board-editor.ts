import {
  BOARD_ID_PATTERN,
  BoardModelError, MAX_ALT_LENGTH, addItem, cutText, anchorOf, beginCellEdit, beginTextEdit, cellsOf, deleteColumn, deleteItems, deleteRow, addLayer, bendsOf, changeLayer, connectorPoints, cropOf, deleteLayer, encodeInk, joinBends, groupItems, hasText, isEmoji, isWebAddress, joinCrop, lineOf, MAX_LINK_ABOUT, MAX_LINK_TITLE, MAX_MEDIA_NAME, picturesOf, layOutBoxes, insertColumn, insertRow, itemsFromJson, itemsToJson, joinShares, joinTags, movePatch, pasteItems, readItem, reorderItems, restoreItems, sideToward, ungroupItems,
  taskLinks, tagsOf, updateItems, visibleName, withGroups, ELEMENTS_ROOT, LAYERS_ROOT, MAX_BENDS, MAX_DIAGRAM_NODES, MAX_MENTIONS, NOTES_ROOT, NO_PAINT, type Author, type BoardItem, type Layer, type BoxItem, type ConnectorItem, type Crop, type DepthMove, type ItemPatch, type NewItem, type Side, type Stamp, type Status,
} from "board-model";
import * as Y from "yjs";
import { START_STATE, Store, type BoardState, type InkLook, type InkTool, type Tool } from "./board-state.ts";
import { partItems } from "./templates.ts";
import { allParts } from "./wireframes.ts";
import { keyCommand, type KeyCommand } from "./board-keys.ts";
import { fitCamera, panBy, zoomAt, zoomTo, type Camera, type Point } from "./camera.ts";
import {
  alignBoxes, boxOf, centreOf, resizeBox, scaleBox, holds, snapBox, spreadBoxes, tidyBoxes, unionOf, overlaps, segmentDistance, type Box, type Edge, type GuideLine, type Handle, type Moves,
} from "./geometry.ts";
import { hitItem, isBox, itemAt, itemsIn, withBentLines, withContents, withStamps } from "./item-shape.ts";
import { replaceIn } from "./find-items.ts";
import { simplifyLine, smoothLine } from "./ink-line.ts";
import { columnPlace, columnStatus, newPlace, type CardItem } from "./card-layout.ts";
import type { PlanView } from "./plan-view.ts";
import { measureText } from "./item-text.ts";
import { cellBox, cellUnder, edgeNear, tableLayout, type Cell, type TableItem } from "./table-layout.ts";
import { BRANCH_GAP, OPPOSITE, TWIG_GAP, besideOf, isAcross, isLaidOut, joinedTo, mapLayout, nextSide, rootOf } from "./mind-map.ts";
import { sortNotes, type NoteOrder } from "./sort-notes.ts";
import { framesInOrder } from "./prototype.ts";
import { DOC_SIZE, docItem, itemsFromText, notesFromText } from "./paste-text.ts";
import { DocSource } from "./doc-source.ts";
import { docHeight } from "./doc-layout.ts";
import { namedIn } from "./mentions.ts";
import { cropPatch, SOUND_SIZE, WEB_PICTURE_SIZE, WEB_SIZE } from "./media-card.ts";
import { NO_PICTURE } from "./board-pictures.ts";
import type { Preview } from "./board-media.ts";
import type { MediaFacts } from "./read-media.ts";
import { playerOf } from "./known-players.ts";
import { gridChoice } from "./grid-choice.ts";
import { canBranch, openTextEditor, type CellStep, type TextEditor } from "./text-editor.ts";

/** What the editor needs from the drawing surface. */
export interface Surface {
  readonly canvas: HTMLCanvasElement;
  readonly overlay: HTMLElement;
  camera: Camera;
  readonly items: readonly BoardItem[];
  viewSize(): { w: number; h: number };
  /** Draws helper lines, and the box of a drag, over the board. */
  drawHelpers(lines: readonly GuideLine[], box: Box | null): void;
  /** Draws the stroke that a hand is still making. */
  drawStroke(line: readonly Point[], look: InkLook & { highlight: boolean }): void;
  /** Hides the drawn text of the item that a textarea covers. */
  coverText(id: string | null): void;
  /** The height that the text of a text block or a table needs at its width. */
  textHeight(item: BoardItem): number;
}

/** One press on the board, from the pointer going down to it going up. */
interface Gesture {
  move(e: PointerEvent, world: Point): void;
  end?(): void;
}

/** The space between the pages of a file. */
const PAGE_GAP = 40;
/** A stretch would spoil these. */
const keepsShape = (item: BoardItem): boolean => ["image", "stamp", "icon"].includes(item.kind) || (item.kind === "media" && item.type === "video");

/** Screen pixels that a pointer may drift before a press becomes a drag. */
const DRAG_START = 3;
const PRESS_REACH = 4;
const SNAP_REACH = 6;
const PASTE_STEP = 24;
/** Screen pixels around the middle of a side that pin a connector to that side. */
const SIDE_REACH = 14;
const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];
/** Screen pixels between a new branch and the edge of the window, which leaves room for the bars. */
const VIEW_EDGE = 80;
const TEMPLATE_GAP = 160;
const STAMP_SIZE = 48;
const ICON_SIZE = 64;
/** A strip of paper with no line around it. */
const TAPE = { w: 180, h: 40, look: { fill: "#ffe58a", stroke: NO_PAINT } } as const;
const NEW_CLASS = "Name\n--\nfield\n--\noperation()";
/** Screen pixels from a line within which a bend goes back into it. */
const BEND_REACH = 6;
const TWICE = 400;
/** Screen pixels that a stroke may stray from the hand, which drops most of its points. */
const INK_REACH = 0.6;
const ERASER_REACH = 8;
const INK_SIDES: [number, number] = [1, 20_000];
const NOTE_SIDES: [number, number] = [40, 2000];
const ELEMENT_SIDES: [number, number] = [8, 20_000];
const NEW_SIZE = { note: { w: 200, h: 120 }, shape: { w: 160, h: 100 }, text: { w: 280, h: 32 }, frame: { w: 800, h: 450 }, card: { w: 240, h: 120 }, table: { w: 480, h: 99 }, code: { w: 420, h: 108 }, doc: DOC_SIZE } as const;
/** The size of a cell in a table that a person draws. */
const CELL_SIZE = { w: 160, h: 33 };
const LEAST_COLUMN = 24;
const COLUMN_STEP = 20;

const sidesOf = (item: Pick<BoardItem, "kind">) => (item.kind === "note" ? NOTE_SIDES : item.kind === "ink" ? INK_SIDES : ELEMENT_SIDES);
const clamp = (value: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, value));

/** Runs a board-model write and drops its validation error, since the model rejects bad input. */
export function tryWrite(write: () => void): void {
  try {
    write();
  } catch (error) {
    if (!(error instanceof BoardModelError)) throw error;
  }
}

/** The items that a board put in the HTML of the clipboard. Any page can write that HTML. */
function copiedItems(html: string): { items: BoardItem[]; from: string } | undefined {
  const [, own, from = ""] = /<meta name="live-board" content="([^"]*)"(?: data-board="([^"]*)")?/.exec(html) ?? [];
  if (own === undefined) return undefined;
  try {
    const items = itemsFromJson(decodeURIComponent(own));
    return items && { items, from: BOARD_ID_PATTERN.test(from) ? from : "" };
  } catch {
    // A stray % from another page doesn't decode.
    return undefined;
  }
}

/** The patch that joins one end of a connector to an object. */
const endAt = (end: "from" | "to", id: string, side: Side | "auto"): ItemPatch => ({ [end]: id, [`${end}Side`]: side });
const point = (end: "from" | "to", { x, y }: Point): ItemPatch => ({ [`${end}X`]: x, [`${end}Y`]: y });

/** The look of the first link of a mind map. */
const BRANCH_LINE: ItemPatch = { route: "curved", endHead: "none" };
const lineLook = ({ route, startHead, endHead, stroke, strokeWidth, dashed, jumps }: ConnectorItem): ItemPatch => ({ route, startHead, endHead, stroke, strokeWidth, dashed, jumps });

/** How one press places boxes that connectors join. */
export type LayoutWay = "down" | "right" | "map";

/** What a button does to the row or the column of the chosen cell. */
export type TableChange = "rowAbove" | "rowBelow" | "columnLeft" | "columnRight" | "deleteRow" | "deleteColumn";

/** Turns presses, keys, and buttons into board-model writes. It owns the tool, the selection, and undo (ADR-0113). */
export class BoardEditor {
  /** The mark on each new item during private writing, and `""` outside it (ADR-0117). */
  author = "";
  /** The name that this person signs new notes with (ADR-0135). */
  writer = "";
  /** The votes that the group may see now. */
  votes: ReadonlyMap<string, number> = new Map();
  /** Takes a press on an item in place of the selection, such as a vote. Returns false to leave it. */
  onPick: ((item: BoardItem) => boolean) | null = null;
  /** The id of this board, which a copy carries along. */
  board = "";
  /** Brings the pictures of a copy from the board that it came from (ADR-0139). */
  onForeign: ((from: string, ids: readonly string[], media: readonly string[]) => Promise<void>) | null = null;
  /** Asks the server what a new web link shows (ADR-0153). */
  onWebLink: ((id: string, url: string) => void) | null = null;
  /** The members whom a text can name, or null without a sign-in (ADR-0148). */
  members: (() => Promise<readonly Author[]>) | null = null;
  /** The address of one object, or null for a guest. */
  linkTo: ((id: string) => string) | null = null;
  private closed = false;
  private picked = false;
  /** The bend that the last press was on, and when. */
  private pressed: { bend: string; at: number } | null = null;
  /** The items as this page shows them. */
  readonly shown = new Store<{ items: readonly BoardItem[]; camera: Camera }>({ items: [], camera: { x: 0, y: 0, zoom: 1 } });
  /** True for a person who may comment on a board that they can't change (ADR-0143). */
  mayComment = false;
  /** Takes the place of a new comment, and the object there. */
  onComment: ((at: Point, item: BoardItem | undefined) => void) | null = null;
  readonly state = new Store<BoardState>(START_STATE);
  private selected: ReadonlySet<string> = new Set();
  /** The press that runs, and the number of undo steps before it. */
  private gesture: { pointerId: number; run: Gesture; steps: number } | null = null;
  private text: TextEditor | null = null;
  /** The members by their accounts, once the page knows them. */
  private readonly named = new Map<string, Author>();
  private spaceDown = false;
  private pastes = 0;
  /** The last look a person chose for each kind, which their next item takes. */
  private readonly looks = new Map<string, ItemPatch>();
  private readonly undoer: Y.UndoManager;

  constructor(
    private readonly doc: Y.Doc,
    private readonly surface: Surface,
  ) {
    // Each gesture and command ends the last step itself, so no timer cuts a slow drag in two.
    this.undoer = new Y.UndoManager([doc.getMap(NOTES_ROOT), doc.getMap(ELEMENTS_ROOT), doc.getMap(LAYERS_ROOT)], { captureTimeout: Number.MAX_SAFE_INTEGER });
    const onStack = () => this.state.set({ canUndo: this.undoer.canUndo(), canRedo: this.undoer.canRedo() });
    for (const event of ["stack-item-added", "stack-item-popped", "stack-cleared"] as const) this.undoer.on(event, onStack);
  }

  destroy(): void {
    this.closed = true;
    this.closeText(false);
    this.undoer.destroy();
  }

  /** Gives the board the keyboard back after a press on a bar. */
  focus(): void {
    this.surface.canvas.focus({ preventScroll: true });
  }

  /**
   * Gives the keyboard back after a click with a pointer, so the next key reaches the board.
   * A click from the keyboard has no detail, and there the button keeps the focus.
   */
  readonly focusAfterPointer = (e: { detail: number }): void => {
    if (e.detail > 0 && !this.text) this.focus();
  };

  get isWriting(): boolean {
    return this.text !== null;
  }

  // Selection

  select(ids: Iterable<string>): void {
    const next = new Set(ids);
    // The chosen cell belongs to one table.
    if (next.size !== 1 || ![...next].every((id) => this.selected.has(id))) this.state.set({ cell: null });
    this.selected = next;
    this.refresh();
  }

  selectedItems(): BoardItem[] {
    return this.surface.items.filter((item) => this.selected.has(item.id));
  }

  private movable(): BoardItem[] {
    return this.readOnly ? [] : this.selectedItems().filter((item) => !item.locked);
  }

  /** Brings the bars, the outline, and the textarea up to date after the board or the camera changed. */
  refresh(): void {
    this.shown.set({ items: this.surface.items, camera: this.surface.camera });
    const items = this.selectedItems();
    if (items.length !== this.selected.size) this.selected = new Set(items.map((item) => item.id));
    const before = this.state.get().selected;
    const same = items.length === before.length && items.every((item, i) => item === before[i]);
    const { camera } = this.surface;
    const box = this.text ? null : unionOf(items);
    const onScreen = (box: Box) => ({ left: (box.x - camera.x) * camera.zoom, top: (box.y - camera.y) * camera.zoom, width: box.w * camera.zoom, height: box.h * camera.zoom });
    const [table, more] = items;
    const { cell } = this.state.get();
    this.state.set({
      zoom: camera.zoom,
      ...(same ? {} : { selected: items }),
      selectionBox: box && onScreen(box),
      cellBox: box && cell && !more && table?.kind === "table" ? onScreen(cellBox(table, cell, measureText)) : null,
    });
    this.placeText();
  }

  // Commands

  setTool(tool: Tool): void {
    if (this.readOnly && !["select", "hand", this.mayComment ? "comment" : ""].includes(tool.name)) return;
    this.closeText(true);
    if (tool.name !== "select") this.select([]);
    this.state.set({ tool });
    this.surface.canvas.style.cursor = { select: "default", hand: "grab", text: "text" }[tool.name as string] ?? "crosshair";
  }

  /** Shows the list of keys, or gives the board the keyboard back. */
  showHelp(help: boolean): void {
    this.state.set({ help });
    if (!help) this.focus();
  }

  /** Writes some fields of objects by their ids, as one step to undo. */
  change(patches: ReadonlyMap<string, ItemPatch>): void {
    if (patches.size) this.step(() => updateItems(this.doc, patches));
  }

  /** Puts other words in place of the found ones, as one step to undo. Returns the number of objects that changed (ADR-0152). */
  replace(ids: readonly string[], words: string, next: string): number {
    this.closeText(true);
    const wanted = new Set(ids);
    const patches = new Map(this.surface.items.flatMap((item): [string, ItemPatch][] => {
      const patch = wanted.has(item.id) ? replaceIn(item, words, next) : undefined;
      return patch ? [[item.id, patch]] : [];
    }));
    if (this.readOnly) return 0;
    this.change(patches);
    this.fitTexts([...patches.keys()]);
    return patches.size;
  }

  showDialog(dialog: BoardState["dialog"]): void {
    this.state.set({ dialog });
  }

  /** Asks the person what the rows of a file become, or forgets them (ADR-0152). */
  showRows(rows: BoardState["rows"]): void {
    if (!this.readOnly || !rows) this.state.set({ rows });
  }

  /** Asks the person which pages of a PDF file go on the board (ADR-0153). */
  showPdf(pdf: File | null): void {
    if (!this.readOnly || !pdf) this.state.set({ pdf });
  }

  /** Plays an object beside the board, or stops. */
  play(playing: string | null): void {
    this.state.set({ playing });
    if (!playing) this.focus();
  }

  /** Opens a bar, or closes the open one and gives the board the keyboard back. */
  showPanel(panel: BoardState["panel"]): void {
    this.state.set({ panel });
    if (!panel) this.focus();
  }

  showMap(map: boolean): void {
    this.state.set({ map });
  }

  /** Selects an object, and moves the board to it. */
  show(id: string): void {
    this.closeText(true);
    this.setTool({ name: "select" });
    this.select([id]);
    this.zoomFit(this.selectedItems());
  }

  /** Makes the objects of the board those of an older version, as one step that undo takes back. */
  restore(version: Y.Doc): void {
    this.closeText(true);
    this.select([]);
    this.step(() => restoreItems(this.doc, version));
  }

  /** Chooses the colour of the next notes. */
  setNoteColour(colour: string): void {
    this.looks.set("note", { ...this.looks.get("note"), colour });
    this.state.set({ noteColour: colour });
  }

  /** Adds one note for each line of a list, in rows. */
  addNotes(list: string): void {
    const colour = this.state.get().noteColour;
    this.insert(notesFromText(list).map((note) => ({ ...note, colour, author: this.signature })));
    this.setTool({ name: "select" });
    this.zoomFit(this.selectedItems());
    this.focus();
  }

  /** The frames that lie in no other frame, in reading order. */
  outerFrames(): BoardItem[] {
    const frames = framesInOrder(this.surface.items);
    return frames.filter((frame) => !frames.some((other) => other !== frame && holds(other, frame)));
  }

  /** Adds rows of text as a table in the middle of the view, such as the answers of a poll. */
  addTable(rows: readonly (readonly string[])[]): void {
    this.insert(itemsFromText(rows.map((row) => row.map((cell) => cell.replace(/\s+/g, " ")).join("\t")).join("\n")));
    this.setTool({ name: "select" });
    this.focus();
  }

  setInk(tool: InkTool, look: Partial<InkLook>): void {
    const { ink } = this.state.get();
    this.state.set({ ink: { ...ink, [tool]: { ...ink[tool], ...look } } });
  }

  /** Lets the person look and not touch, or lets them write again (ADR-0121). */
  setReadOnly(readOnly: boolean): void {
    if (readOnly) {
      this.closeText(false);
      this.setTool({ name: "select" });
      this.clearUndo();
    }
    this.state.set({ readOnly });
  }

  private get readOnly(): boolean {
    return this.state.get().readOnly;
  }

  /** Every write of the editor comes through here, so a viewer changes nothing. */
  private write(run: () => void): void {
    if (!this.readOnly) tryWrite(run);
  }

  /** Runs one write as one undo step. */
  private step(write: () => void): void {
    if (this.readOnly) return;
    this.undoer.stopCapturing();
    tryWrite(write);
    this.undoer.stopCapturing();
  }

  undo(): void {
    this.closeText(true);
    this.undoer.undo();
  }

  redo(): void {
    this.undoer.redo();
  }

  /** Forgets the steps, for writes that the person did not make. */
  clearUndo(): void {
    this.undoer.clear();
  }

  /** Deletes the selected items with their stamps. The contents of a frame stay. */
  deleteSelected(): void {
    const ids = withStamps(this.surface.items, this.movable()).filter((item) => !item.locked).map((item) => item.id);
    this.step(() => deleteItems(this.doc, ids));
  }

  /** Changes the look of the selected items, and of the next new ones of the same kinds. */
  style(patch: ItemPatch): void {
    const items = this.movable();
    for (const kind of new Set(items.map((item) => item.kind))) this.looks.set(kind, { ...this.looks.get(kind), ...patch });
    if (typeof patch["colour"] === "string") this.state.set({ noteColour: patch["colour"] });
    this.step(() => updateItems(this.doc, new Map(items.map((item) => [item.id, patch]))));
    this.fitTexts(items.map((item) => item.id));
  }

  /** Nobody signs a note during private writing (ADR-0117). */
  private get signature(): string {
    return this.author ? "" : visibleName(this.writer);
  }

  /** The name of a new voice note. */
  get voiceName(): string {
    return this.signature ? `Voice note by ${this.signature}` : "Voice note";
  }

  /** Adds a tag to the selected notes and tasks, or takes it off. */
  tag(tag: string, on: boolean): void {
    const [name] = tagsOf(joinTags([tag]));
    if (!name) return;
    const notes = this.movable().filter((item) => item.kind === "note" || item.kind === "card");
    const next = (tags: string) => joinTags(on ? [...tagsOf(tags), name] : tagsOf(tags).filter((other) => other !== name));
    this.step(() => updateItems(this.doc, new Map(notes.map((note) => [note.id, { tags: next(note.tags) }]))));
  }

  /** Takes the name of the writer off the selected notes. */
  unsign(): void {
    const notes = this.movable().filter((item) => item.kind === "note");
    this.step(() => updateItems(this.doc, new Map(notes.map((note) => [note.id, { author: "" }]))));
  }

  /** Changes the selected tasks. The next new task starts afresh, so this isn't a look. */
  setTask(patch: ItemPatch): void {
    this.changeTasks(new Map(this.movable().map((item) => [item.id, patch])));
  }

  /** Changes tasks. A card that lies in a column of the board moves to the column of its new status (ADR-0150). */
  changeTasks(patches: ReadonlyMap<string, ItemPatch>): void {
    let { items } = this.surface;
    const changes = new Map<string, ItemPatch>();
    for (const [id, patch] of patches) {
      const card = items.find((item) => item.id === id);
      if (card?.kind !== "card" || card.locked || Object.keys(patch).length === 0) continue;
      const place = patch.status ? columnPlace(items, card, patch.status as Status) : undefined;
      changes.set(id, { ...patch, ...place });
      // The next card of this change must see this one in its new place.
      if (place) items = items.map((item) => (item === card ? { ...card, ...place } : item));
    }
    if (changes.size) this.step(() => updateItems(this.doc, changes));
  }

  /** Adds a task with its words: in the column of its status, or under the tasks beside it. */
  addTask(text: string, patch: ItemPatch, beside: readonly string[] = []): void {
    const { items } = this.surface;
    const size = NEW_SIZE.card;
    const cards = items.filter((item): item is CardItem => item.kind === "card");
    const near = cards.filter((card) => beside.includes(card.id));
    const last = (near.length ? near : cards).reduce<CardItem | undefined>((low, card) => (low && low.y + low.h > card.y + card.h ? low : card), undefined);
    const middle = this.viewMiddle();
    const start = last ? { x: last.x, y: last.y + last.h + PASTE_STEP } : { x: middle.x - size.w / 2, y: middle.y - size.h / 2 };
    const place = newPlace(items, (patch.status ?? "todo") as Status, size) ?? this.freePlace({ ...size }, start, true);
    this.step(() => this.select([addItem(this.doc, { ...this.looks.get("card"), ...patch, kind: "card", text, ...place, ...size, by: this.author })]));
  }

  /** Makes the selected tasks wait for another one, with an arrow between them (ADR-0150). */
  waitFor(before: string): void {
    const tasks = this.movable().filter((item) => item.kind === "card" && item.id !== before);
    const known = new Set(taskLinks(this.surface.items).filter((link) => link.before.id === before).map((link) => link.after.id));
    const fresh = tasks.filter((task) => !known.has(task.id));
    if (fresh.length) this.step(() => this.doc.transact(() => fresh.forEach((task) => this.addConnector({ from: before, to: task.id, startHead: "none", endHead: "arrow" }))));
  }

  /** Takes the arrow between two tasks away. */
  dropLink(line: string): void {
    if (this.surface.items.some((item) => item.id === line && !item.locked)) this.step(() => deleteItems(this.doc, [line]));
  }

  /** Asks everyone for the effort of a task. Returns false while another poll runs. */
  estimate: (task: CardItem) => boolean = () => false;

  /** Opens the plan of the board, or closes it (ADR-0150). */
  showPlan(plan: PlanView | null): void {
    if (plan) this.closeText(true);
    this.state.set({ plan });
    if (!plan) this.focus();
  }

  /** Gives each card the status of the column that it lies in now. */
  private settleCards(ids: Iterable<string>): void {
    const moved = new Set(ids);
    const { items } = this.surface;
    const patches = items.filter((item) => item.kind === "card" && moved.has(item.id)).flatMap((card): [string, ItemPatch][] => {
      const status = columnStatus(items, card);
      return status ? [[card.id, { status }]] : [];
    });
    if (patches.length) this.write(() => updateItems(this.doc, new Map(patches)));
  }

  /** The one selected table that a person may change. */
  private get table(): TableItem | undefined {
    const [item, more] = this.movable();
    return !more && item?.kind === "table" ? item : undefined;
  }

  /** The chosen cell, or the last one, as far as the table still has it. */
  private cellOf(table: TableItem): Cell {
    const { rows } = tableLayout(table, measureText);
    const [row, column] = [rows.length - 1, (rows[0] as string[]).length - 1];
    const { cell } = this.state.get();
    return cell ? { row: Math.min(cell.row, row), column: Math.min(cell.column, column) } : { row, column };
  }

  /** Adds or removes the row or the column at the chosen cell, and keeps the choice on what is there next. */
  changeTable(change: TableChange): void {
    const { table } = this;
    if (!table) return;
    const { row, column } = this.cellOf(table);
    const run: Record<TableChange, () => boolean> = {
      rowAbove: () => insertRow(this.doc, table.id, row),
      rowBelow: () => insertRow(this.doc, table.id, row + 1),
      columnLeft: () => insertColumn(this.doc, table.id, column),
      columnRight: () => insertColumn(this.doc, table.id, column + 1),
      deleteRow: () => deleteRow(this.doc, table.id, row),
      deleteColumn: () => deleteColumn(this.doc, table.id, column),
    };
    let done = false;
    this.step(() => {
      done = run[change]();
      this.fitTexts([table.id]);
    });
    if (done) this.state.set({ cell: { row: row + Number(change === "rowBelow"), column: column + Number(change === "columnRight") } });
    this.refresh();
    this.state.set({ cell: this.table ? this.cellOf(this.table) : null });
  }

  /** Makes the column of the chosen cell wider or narrower, and leaves the others as they are. */
  widenColumn(by: 1 | -1): void {
    const { table } = this;
    if (!table) return;
    const { xs } = tableLayout(table, measureText);
    const { column } = this.cellOf(table);
    const widths = xs.slice(1).map((x, i) => Math.max(LEAST_COLUMN, x - (xs[i] as number) + (i === column ? by * COLUMN_STEP : 0)));
    this.step(() => {
      updateItems(this.doc, new Map([[table.id, { columns: joinShares(widths), w: clamp(widths.reduce((sum, width) => sum + width, 0), ELEMENT_SIDES) }]]));
      this.fitTexts([table.id]);
    });
  }

  /** Moves the line between two columns. The table keeps its width. */
  private moveEdge(table: TableItem, column: number, start: Point): Gesture {
    const { xs } = tableLayout(table, measureText);
    const widths = xs.slice(1).map((x, i) => x - (xs[i] as number));
    const [left, right] = [widths[column] as number, widths[column + 1] as number];
    return {
      move: (_, world) => {
        const dx = Math.max(LEAST_COLUMN - left, Math.min(right - LEAST_COLUMN, world.x - start.x));
        const next = widths.map((width, i) => (i === column ? left + dx : i === column + 1 ? right - dx : width));
        this.write(() => updateItems(this.doc, new Map([[table.id, { columns: joinShares(next) }]])));
      },
      end: () => this.fitTexts([table.id]),
    };
  }

  lock(locked: boolean): void {
    const items = this.selectedItems();
    this.step(() => updateItems(this.doc, new Map(items.map((item) => [item.id, { locked }]))));
  }

  order(move: DepthMove): void {
    this.step(() => reorderItems(this.doc, new Set(this.movable().map((item) => item.id)), move));
  }

  group(): void {
    const ids = this.movable().map((item) => item.id);
    if (ids.length > 1) this.step(() => groupItems(this.doc, ids));
  }

  ungroup(): void {
    this.step(() => ungroupItems(this.doc, this.movable().map((item) => item.id)));
  }

  /** What a move takes along: the selected items, and what lies in a selected frame. */
  private movers(): BoardItem[] {
    return withBentLines(this.surface.items, withContents(this.surface.items, this.movable())).filter((item) => !item.locked);
  }

  /** Places items anew. Connectors follow by themselves, and the contents of a frame go with it. */
  private arrange(plan: (items: BoxItem[]) => Moves): void {
    const chosen = this.movable().filter(isBox);
    const patches = this.placed(chosen, plan(chosen));
    this.step(() => updateItems(this.doc, patches));
  }

  /** The moves of some boxes, with what lies in each frame and the stamps on each box. */
  private placed(boxes: readonly BoxItem[], moves: Moves): Map<string, ItemPatch> {
    const patches = new Map<string, ItemPatch>(moves);
    const ids = new Set(boxes.map((box) => box.id));
    for (const box of boxes) {
      const { x = box.x, y = box.y } = moves.get(box.id) ?? {};
      if (x === box.x && y === box.y) continue;
      const along = withContents(this.surface.items, [box]).filter((item) => !item.locked && !ids.has(item.id));
      for (const item of along) patches.set(item.id, movePatch(item, x - box.x, y - box.y));
    }
    return patches;
  }

  /** The connectors that join two objects. */
  private get links(): ConnectorItem[] {
    return this.surface.items.filter((item): item is ConnectorItem => item.kind === "connector" && item.from !== "" && item.to !== "" && item.from !== item.to);
  }

  /** What a layout would place: the chosen boxes that connectors join, or everything that is joined to the one chosen box. */
  linkedBoxes(): BoxItem[] {
    const chosen = this.movable().filter(isBox);
    if (chosen.length === 0) return [];
    const { links } = this;
    const reach = chosen.length === 1 ? joinedTo([(chosen[0] as BoxItem).id], links) : new Set(chosen.map((box) => box.id));
    const boxes = this.surface.items.filter((item): item is BoxItem => isBox(item) && !item.locked && reach.has(item.id));
    const ids = new Set(boxes.map((box) => box.id));
    const joined = new Set(links.filter(({ from, to }) => ids.has(from) && ids.has(to)).flatMap(({ from, to }) => [from, to]));
    return boxes.filter((box) => joined.has(box.id));
  }

  /** Places joined boxes in layers along their connectors, or as branches around a middle (ADR-0138). */
  layOut(way: LayoutWay): void {
    const boxes = this.linkedBoxes();
    const all = unionOf(boxes);
    if (!all) return;
    const ids = new Set(boxes.map((box) => box.id));
    const links = this.links.filter(({ from, to }) => ids.has(from) && ids.has(to));
    const moves: Moves = new Map();
    const ends = new Map<string, ItemPatch>();
    if (way === "map") {
      const chosen = this.selectedItems();
      let rest = boxes;
      // Each group of joined boxes is a map of its own.
      while (rest.length) {
        const group = joinedTo([(rest[0] as BoxItem).id], links);
        const own = rest.filter((box) => group.has(box.id));
        rest = rest.filter((box) => !group.has(box.id));
        const root = rootOf(own.map((box) => box.id), links.filter(({ from }) => group.has(from)), chosen.length === 1 ? chosen[0]?.id : undefined) as string;
        const map = mapLayout(own, links, root, true);
        for (const [id, place] of map.places) moves.set(id, place);
        for (const link of links) {
          const out = map.parents.get(link.to) === link.from ? map.sides.get(link.to) : undefined;
          const back = map.parents.get(link.from) === link.to ? map.sides.get(link.from) : undefined;
          if (out) ends.set(link.id, { fromSide: out, toSide: OPPOSITE[out] });
          else if (back) ends.set(link.id, { fromSide: OPPOSITE[back], toSide: back });
          else if (group.has(link.from)) ends.set(link.id, { fromSide: "auto", toSide: "auto" });
        }
      }
    } else {
      // The boxes of a layer start in the order that they have now.
      const order = [...boxes].sort((a, b) => (way === "down" ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x));
      const { places, routes } = layOutBoxes(new Map(order.map((box) => [box.id, { w: box.w, h: box.h, shape: box.kind === "shape" ? box.shape : "rect" }])), links, way);
      for (const [id, { x, y }] of places) moves.set(id, { x: Math.round(all.x) + x, y: Math.round(all.y) + y });
      links.forEach((link, i) => ends.set(link.id, { fromSide: routes[i]?.startSide ?? "auto", toSide: routes[i]?.endSide ?? "auto" }));
    }
    const patches = this.placed(boxes, moves);
    for (const { id, locked } of links) if (!locked) patches.set(id, { ...ends.get(id), bends: "" });
    this.step(() => updateItems(this.doc, patches));
  }

  /** Sorts the selected notes by what they share, or by their votes. */
  sort(by: NoteOrder): void {
    this.arrange((items) => sortNotes(items.filter((item) => item.kind === "note"), by, this.votes));
  }

  align(edge: Edge): void {
    this.arrange((items) => alignBoxes(items, edge));
  }

  spread(axis: "x" | "y"): void {
    this.arrange((items) => spreadBoxes(items, axis));
  }

  tidy(): void {
    this.arrange((items) => tidyBoxes(items));
  }

  nudge(dx: number, dy: number): void {
    this.step(() => updateItems(this.doc, new Map(this.movers().map((item) => [item.id, movePatch(item, dx, dy)]))));
  }

  /** Makes the selected objects wider or taller, with their top left corners in place. */
  sizeBy(dw: number, dh: number): void {
    const boxes = this.movable().filter(isBox);
    const patches = boxes.map((item): [string, ItemPatch] => {
      const sides = sidesOf(item);
      // A picture and a stamp keep their shape. A text block takes its height from its words.
      const scale = Math.max((item.w + dw) / item.w, sides[0] / item.w) * Math.max((item.h + dh) / item.h, sides[0] / item.h);
      if (keepsShape(item)) return [item.id, { w: clamp(item.w * scale, sides), h: clamp(item.h * scale, sides) }];
      return [item.id, { w: clamp(item.w + dw, sides), ...(item.kind === "text" ? {} : { h: clamp(item.h + dh, sides) }) }];
    });
    this.step(() => {
      updateItems(this.doc, new Map(patches));
      this.fitTexts(boxes.map((item) => item.id));
    });
  }

  duplicate(): void {
    this.paste(withContents(this.surface.items, this.selectedItems()), PASTE_STEP, PASTE_STEP);
  }

  /** A template says what a group will do, so `author` leaves it in sight during private writing. */
  private paste(items: readonly BoardItem[], dx: number, dy: number, author = this.author): void {
    if (items.length === 0) return;
    this.step(() => {
      const ids = pasteItems(this.doc, items, dx, dy);
      if (this.author) updateItems(this.doc, new Map(ids.map((id) => [id, { by: author }])));
      this.settleCards(ids);
      this.select(ids);
    });
  }

  /** Adds items around the middle of the view, selects them, and brings them into sight. */
  insert(items: readonly BoardItem[], author = this.author): void {
    const box = unionOf(items);
    if (!box) return;
    const middle = this.viewMiddle();
    this.paste(items, middle.x - box.x - box.w / 2, middle.y - box.y - box.h / 2, author);
  }

  /** Adds a picture in the middle of the view, or around a place, at a size that leaves the board in sight. */
  insertPicture(picture: { id: string; w: number; h: number }, shift = 0, at = this.viewMiddle()): void {
    this.placeBox({ kind: "image", picture: picture.id }, this.sizeInView(picture), shift, at);
  }

  private sizeInView({ w, h }: { w: number; h: number }): { w: number; h: number } {
    const { view } = this;
    const scale = Math.min(1 / this.surface.camera.zoom, (view.w * 0.6) / w, (view.h * 0.6) / h);
    return { w: clamp(w * scale, ELEMENT_SIDES), h: clamp(h * scale, ELEMENT_SIDES) };
  }

  /** Adds one object around a place, and selects it. */
  private placeBox(item: ItemPatch & { kind: "image" | "media" | "web" }, { w, h }: { w: number; h: number }, shift: number, at: Point): string {
    let id = "";
    this.step(() => {
      id = addItem(this.doc, { ...item, x: at.x - w / 2 + shift, y: at.y - h / 2 + shift, w, h, by: this.author } as NewItem);
      this.setTool({ name: "select" });
      this.select([id]);
    });
    return id;
  }

  /** Adds a video or a sound whose bytes are on the server. */
  insertMedia({ type, seconds, w, h, ...rest }: MediaFacts & { file: string; name: string; coverId?: string }, shift = 0, at = this.viewMiddle()): void {
    const size = type === "video" ? this.sizeInView({ w, h }) : SOUND_SIZE;
    this.placeBox({ kind: "media", file: rest.file, type, name: lineOf(rest.name, MAX_MEDIA_NAME), seconds, cover: rest.coverId ?? "" }, size, shift, at);
  }

  /** Adds a card for a web address. False when the words are no address. */
  insertWebLink(address: string, at = this.viewMiddle()): boolean {
    const url = address.trim();
    if (!isWebAddress(url) || this.readOnly) return false;
    const id = this.placeBox({ kind: "web", url }, WEB_SIZE, 0, at);
    this.onWebLink?.(id, url);
    return true;
  }

  /** Writes on a card what the server found. An undo takes the card as a whole, so this is no step of its own. */
  fillWebLink(id: string, { title, about, site, cover }: Preview): void {
    const item = this.surface.items.find((entry) => entry.id === id);
    if (this.closed || this.readOnly || item?.kind !== "web" || item.locked) return;
    // A card that a person sized keeps its size.
    const grow = cover && item.w === WEB_SIZE.w && item.h === WEB_SIZE.h ? WEB_PICTURE_SIZE : {};
    const patch = { title: lineOf(title, MAX_LINK_TITLE), about: lineOf(about, MAX_LINK_ABOUT), site: lineOf(site, MAX_LINK_TITLE), cover, ...grow };
    tryWrite(() => this.doc.transact(() => updateItems(this.doc, new Map([[id, patch]])), "web-link"));
  }

  /** Adds the pages of a PDF file in rows, as one step to undo. */
  insertPages(name: string, pages: readonly { id: string; w: number; h: number; page: number }[]): void {
    const columns = Math.ceil(Math.sqrt(pages.length));
    const width = 480;
    const tallest = Math.max(...pages.map(({ w, h }) => (width * h) / w));
    this.insertTemplate(pages.map(({ id, w, h, page }, i): BoardItem => ({
      id: `page${i}`, kind: "image", picture: id, alt: cutText(`${name}, page ${page}`, MAX_ALT_LENGTH), crop: "", corners: "square", link: "", z: i, group: "", locked: false, by: "", layer: "", named: "",
      x: (i % columns) * (width + PAGE_GAP), y: Math.floor(i / columns) * (tallest + PAGE_GAP), w: width, h: clamp((width * h) / w, ELEMENT_SIDES),
    })), undefined, this.author);
  }

  /** Shows a part of a picture, with other corners if need be (ADR-0153). */
  crop(id: string, crop: Crop, corners: "square" | "round" | "circle"): void {
    const item = this.surface.items.find((entry) => entry.id === id);
    if (item?.kind !== "image" || item.locked) return;
    // The box follows the steps that the picture stores, so the whole picture comes back at its old size.
    const text = joinCrop(crop);
    const box = cropPatch(item, cropOf(text));
    this.change(new Map([[id, { x: box.x, y: box.y, w: clamp(box.w, ELEMENT_SIDES), h: clamp(box.h, ELEMENT_SIDES), crop: text, corners }]]));
  }

  /** Adds a document from a file, as a picture goes in. */
  insertDoc(text: string, shift = 0, at = this.viewMiddle()): void {
    const item = docItem(text);
    this.step(() => {
      this.setTool({ name: "select" });
      this.select([addItem(this.doc, { kind: "doc", text: item.text, w: item.w, h: item.h, x: at.x - item.w / 2 + shift, y: at.y - item.h / 2 + shift, by: this.author })]);
    });
  }

  /** Makes each chosen document as tall as its text. */
  fitDocs(): void {
    const docs = this.movable().filter((item) => item.kind === "doc");
    this.step(() => updateItems(this.doc, new Map(docs.map((item) => [item.id, { h: clamp(docHeight(item), ELEMENT_SIDES) }]))));
  }

  /** The live text of a document for the wide view. Undefined for a person who can't change it. */
  docSource(id: string): DocSource | undefined {
    if (this.readOnly || this.surface.items.find((entry) => entry.id === id)?.locked !== false) return undefined;
    return DocSource.open(this.doc, id, this.undoer);
  }

  closeDoc(): void {
    this.state.set({ doc: null });
    this.undoer.stopCapturing();
    this.focus();
  }

  /** Adds a ready board beside what is there, and shows it whole. */
  insertTemplate(items: readonly BoardItem[], at?: Point, author = ""): void {
    const box = unionOf(items);
    if (!box) return;
    const board = unionOf(this.surface.items);
    if (at) this.paste(items, Math.round(at.x - box.x - box.w / 2), Math.round(at.y - box.y - box.h / 2), author);
    else if (board) this.paste(items, board.x + board.w + TEMPLATE_GAP - box.x, board.y - box.y, author);
    else this.insert(items, author);
    this.setTool({ name: "select" });
    this.zoomFit(this.selectedItems());
    this.select([]);
    this.focus();
  }

  /** Adds the rows of a file, which count as what this person wrote (ADR-0152). */
  insertRows(items: readonly BoardItem[]): void {
    this.insertTemplate(items, undefined, this.author);
  }

  /** Moves the board so that a place is in the middle. */
  lookAt(at: Point): void {
    const { w, h } = this.surface.viewSize();
    const { zoom } = this.surface.camera;
    this.surface.camera = { x: at.x - w / 2 / zoom, y: at.y - h / 2 / zoom, zoom };
  }

  /** Makes the selected items open a frame while the board plays, or takes that away with `""`. */
  link(frame: string): void {
    // The largest object of a group carries its link, so one group shows one mark.
    const largest = new Map<string, BoardItem>();
    for (const item of this.selectedItems()) {
      const before = largest.get(item.group || item.id);
      if (!before || item.w * item.h > before.w * before.h) largest.set(item.group || item.id, item);
    }
    const carriers = new Set([...largest.values()].map((item) => item.id));
    this.step(() => updateItems(this.doc, new Map([...this.selected].map((id) => [id, { link: carriers.has(id) ? frame : "" }]))));
  }

  /** Adds one item, and selects it. */
  add(item: NewItem): void {
    this.step(() => this.select([addItem(this.doc, item)]));
  }

  // Connectors

  /** Joins the selected objects one after another, in reading order. */
  connect(): void {
    const boxes = this.selectedItems().filter(isBox).sort((a, b) => a.y - b.y || a.x - b.x);
    this.step(() =>
      this.doc.transact(() => {
        boxes.slice(1).forEach((box, i) => this.addConnector({ ...endAt("from", (boxes[i] as BoxItem).id, "auto"), ...endAt("to", box.id, "auto") }));
      }),
    );
  }

  private addConnector(ends: ItemPatch): string {
    return addItem(this.doc, { ...this.looks.get("connector"), fromX: 0, fromY: 0, toX: 0, toY: 0, ...ends, kind: "connector" });
  }

  /** Adds an empty copy of the selected object on one side, with a connector to it, and starts writing in it. */
  grow(side: Side): void {
    const [item, more] = this.selectedItems();
    if (this.readOnly || !item || more || !isBox(item) || !hasText(item)) return;
    const across = side === "left" || side === "right";
    const forward = side === "right" || side === "bottom" ? 1 : -1;
    const place = across ? { x: item.x + forward * (item.w + BRANCH_GAP), y: item.y } : { x: item.x, y: item.y + forward * (item.h + BRANCH_GAP) };
    this.addJoined(item, this.freePlace(item, place, across), { ...endAt("from", item.id, side), toSide: "auto" });
  }

  /** The first place, along one axis, where a box like `item` covers nothing. */
  private freePlace(item: { w: number; h: number }, start: Point, down: boolean): Point {
    const boxes = this.surface.items.filter((box) => isBox(box) && box.kind !== "frame");
    const place = { ...start };
    // It steps aside until nothing is in the way, so a second press makes a branch.
    for (let i = 0; i < 50 && boxes.some((box) => overlaps(box, { ...place, w: item.w, h: item.h })); i++) {
      if (down) place.y += item.h + PASTE_STEP;
      else place.x += item.w + PASTE_STEP;
    }
    return place;
  }

  /** Adds an empty box that looks like `item`, with a connector to it, and starts writing in it. `more` gives what moves with it. */
  private addJoined(item: BoxItem, place: Point, line: ItemPatch, more?: (id: string) => Map<string, ItemPatch>): void {
    let id = "";
    this.step(() =>
      this.doc.transact(() => {
        id = addItem(this.doc, { ...item, ...place, id: undefined, z: undefined, text: "", group: "", locked: false, by: this.author, ...(item.kind === "note" ? { author: this.signature, tags: "" } : item.kind === "card" ? { person: "", due: "", start: "", effort: 0, steps: "" } : {}) } as NewItem);
        this.addConnector({ ...line, to: id });
        if (more) updateItems(this.doc, more(id));
      }),
    );
    this.select([id]);
    this.bringIntoView(id);
    this.openText(id);
  }

  /** Moves the board as little as it takes to show all of an object. */
  private bringIntoView(id: string): void {
    const box = this.surface.items.find((item) => item.id === id);
    const { view } = this;
    if (!box || holds(view, box)) return;
    const { camera } = this.surface;
    const edge = VIEW_EDGE / camera.zoom;
    const shift = (at: number, size: number, from: number, room: number) => Math.min(0, at - edge - from) || Math.max(0, at + size + edge - from - room);
    this.surface.camera = { ...camera, x: camera.x + shift(box.x, box.w, view.x, view.w), y: camera.y + shift(box.y, box.h, view.y, view.h) };
  }

  /** Adds a branch to an object, or with `beside` one more branch next to it. A map that is in order stays in order (ADR-0138). */
  private branch(id: string, beside: boolean): void {
    const boxes = new Map(this.surface.items.filter(isBox).map((box) => [box.id, box]));
    const links = this.links.filter(({ from, to }) => boxes.has(from) && boxes.has(to));
    const above = (child: string) => links.find(({ to }) => to === child);
    const here = boxes.get(id);
    const parent = beside ? boxes.get(above(id)?.from ?? "") : here;
    if (!here || !parent) return;
    const twigs = links.filter(({ from }) => from === parent.id).map((line) => ({ line, box: boxes.get(line.to) as BoxItem }));
    const sideOf = (box: BoxItem) => sideToward(parent, box);
    const root = boxes.get(above(parent.id)?.from ?? "");
    const side = beside ? sideOf(here) : nextSide(twigs.map(({ box }) => sideOf(box)), root && sideToward(root, parent));
    const across = isAcross(side);
    const end = (box: BoxItem) => (across ? box.y + box.h : box.x + box.w);
    const row = twigs.filter(({ box }) => sideOf(box) === side).sort((a, b) => end(a.box) - end(b.box));
    const last = beside ? here : row.at(-1)?.box;
    const model = [last, ...twigs.map(({ box }) => box)].find((box) => box && canBranch(box)) ?? parent;
    const look = row.at(-1)?.line ?? twigs.at(-1)?.line ?? above(parent.id);
    const line = { ...(look ? lineLook(look) : BRANCH_LINE), ...endAt("from", parent.id, side), toSide: OPPOSITE[side] };
    const middle = centreOf(parent);
    const start = last ? end(last) + TWIG_GAP : across ? middle.y - model.h / 2 : middle.x - model.w / 2;
    const place = besideOf(parent, model, side, start);

    const group = joinedTo([parent.id], links);
    const own = [...boxes.values()].filter((box) => group.has(box.id));
    const joints = links.filter(({ from }) => group.has(from));
    let top = parent.id;
    for (const seen = new Set<string>(); !seen.has(top); top = above(top)?.from ?? top) seen.add(top);
    const inOrder = own.length <= MAX_DIAGRAM_NODES && joints.length < own.length && own.every((box) => !box.locked) && isLaidOut(own, mapLayout(own, joints, top));
    if (!inOrder) return this.addJoined(model, this.freePlace(model, place, across), line);
    // The new box sorts right after the one before it, however tall the two are.
    const after = last ? (across ? { x: place.x, y: centreOf(last).y - model.h / 2 + 0.5 } : { x: centreOf(last).x - model.w / 2 + 0.5, y: place.y }) : place;
    this.addJoined(model, place, line, (added) => this.placed(own, mapLayout([...own, { id: added, ...after, w: model.w, h: model.h }], [...joints, { from: parent.id, to: added }], top).places));
  }

  /** Starts at the dot on one side of the selected object. A drag draws a connector, and a click grows a copy. */
  linkFrom(e: PointerEvent, side: Side): void {
    const [item] = this.selectedItems();
    if (this.readOnly || !item || !isBox(item) || this.gesture) return;
    const gesture = this.drawConnector(e, () => ({ ...endAt("from", item.id, side), ...point("from", anchorOf(item, side)) }), () => this.grow(side));
    this.hold(e, gesture);
  }

  /** Starts moving one end of the selected connector. */
  moveEnd(e: PointerEvent, end: "from" | "to"): void {
    const [item] = this.movable();
    if (item?.kind !== "connector" || this.gesture) return;
    this.undoer.stopCapturing();
    const move = (_: PointerEvent, world: Point) => this.placeEnd(item.id, end, world);
    this.hold(e, { move });
  }

  /** Moves a bend of the selected line, or pulls a new one out of it. Two presses take a bend out, and so does a drag back into the line (ADR-0151). */
  moveBend(e: PointerEvent, at: number, isNew: boolean): void {
    const [item] = this.movable();
    if (item?.kind !== "connector" || this.gesture) return;
    const rest = bendsOf(item.bends);
    if (!isNew) rest.splice(at, 1);
    const write = (bends: readonly Point[]) => this.write(() => updateItems(this.doc, new Map([[item.id, { bends: joinBends(bends) }]])));
    this.undoer.stopCapturing();
    const twice = !isNew && this.pressed?.bend === `${item.id} ${at}` && e.timeStamp - this.pressed.at < TWICE;
    this.pressed = { bend: `${item.id} ${at}`, at: e.timeStamp };
    if (twice) {
      write(rest);
      // The browser still sends a double click, which would open the words of the line.
      this.picked = true;
      return;
    }
    if (isNew && rest.length >= MAX_BENDS) return;
    const reach = BEND_REACH / this.surface.camera.zoom;
    const near = [rest[at - 1] ?? { x: item.startX, y: item.startY }, rest[at] ?? { x: item.endX, y: item.endY }];
    const start = { x: e.clientX, y: e.clientY };
    let bend: Point | undefined;
    const move = (event: PointerEvent, world: Point) => {
      if (!bend && Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_START) return;
      this.pressed = null;
      const free = event.ctrlKey || event.metaKey;
      // A bend lines up with the stops beside it, so a stretch runs straight.
      const along = (axis: "x" | "y") => (free ? undefined : near.find((stop) => Math.abs(stop[axis] - world[axis]) <= reach)?.[axis]) ?? (free ? world[axis] : gridChoice().place(world[axis]));
      bend = { x: along("x"), y: along("y") };
      write([...rest.slice(0, at), bend, ...rest.slice(at)]);
    };
    const end = () => {
      if (!bend) return;
      const line = connectorPoints({ ...item, bends: joinBends(rest) });
      if (line.slice(1).some((to, i) => segmentDistance(bend as Point, line[i] as Point, to) <= reach)) write(rest);
    };
    this.hold(e, { move, end });
  }

  // Layers

  /** Takes the layers that the board has now. */
  setLayers(layers: readonly Layer[]): void {
    if (JSON.stringify(layers) !== JSON.stringify(this.state.get().layers)) this.state.set({ layers });
  }

  addLayer(name: string): void {
    this.step(() => addLayer(this.doc, name));
  }

  changeLayer(id: string, patch: Partial<Pick<Layer, "name" | "hidden" | "locked">>): void {
    this.step(() => changeLayer(this.doc, id, patch));
  }

  deleteLayer(id: string): void {
    this.step(() => deleteLayer(this.doc, id));
  }

  /** Puts the selected objects in a layer, or in none. What lies in a frame goes along. */
  toLayer(layer: string): void {
    this.step(() => updateItems(this.doc, new Map(this.movers().map((item) => [item.id, { layer }]))));
  }

  private hold(e: PointerEvent, run: Gesture, steps = this.undoer.undoStack.length): void {
    this.gesture = { pointerId: e.pointerId, run, steps };
    this.surface.canvas.setPointerCapture(e.pointerId);
  }

  /** The end of a connector at a world point: on the object there, or loose. It never joins an object to itself. */
  private endFor(end: "from" | "to", world: Point, except: string): { patch: ItemPatch; target: BoxItem | undefined } {
    const reach = SIDE_REACH / this.surface.camera.zoom;
    const boxes = this.surface.items.filter((item): item is BoxItem => isBox(item) && item.id !== except);
    const sideOf = (box: BoxItem) =>
      SIDES.find((side) => {
        const anchor = anchorOf(box, side);
        return Math.hypot(anchor.x - world.x, anchor.y - world.y) <= reach;
      });
    // The point on a side lies on the edge, so a press there may miss the object itself.
    const target = itemAt(boxes, world) ?? boxes.filter((box) => sideOf(box) !== undefined).at(-1);
    const side = (target && sideOf(target)) ?? "auto";
    return { patch: { ...endAt(end, target?.id ?? "", side), ...point(end, world) }, target };
  }

  private placeEnd(id: string, end: "from" | "to", world: Point): void {
    const line = this.surface.items.find((item) => item.id === id);
    if (line?.kind !== "connector") return;
    const { patch, target } = this.endFor(end, world, end === "from" ? line.to : line.from);
    this.write(() => updateItems(this.doc, new Map([[id, patch]])));
    this.surface.drawHelpers([], target ?? null);
  }

  private drawConnector(e: PointerEvent, start: () => ItemPatch, onClick: () => void): Gesture {
    const from = { x: e.clientX, y: e.clientY };
    let id = "";
    this.undoer.stopCapturing();
    return {
      move: (event, world) => {
        if (!id && Math.hypot(event.clientX - from.x, event.clientY - from.y) < DRAG_START) return;
        if (!id) this.write(() => (id = this.addConnector({ ...start(), ...point("to", world) })));
        this.placeEnd(id, "to", world);
      },
      end: () => {
        if (!id) return onClick();
        this.setTool({ name: "select" });
        this.select([id]);
      },
    };
  }

  // Clipboard

  copy(data: DataTransfer): boolean {
    const items = withContents(this.surface.items, this.selectedItems());
    if (items.length === 0) return false;
    this.pastes = 0;
    data.setData("text/plain", items.flatMap((item) => (item.kind === "table" ? [item.cells.replaceAll("\u2028", " ")] : hasText(item) ? [item.text] : [])).join("\n"));
    data.setData("text/html", `<meta name="live-board" content="${encodeURIComponent(itemsToJson(items))}"${this.board ? ` data-board="${this.board}"` : ""}>`);
    return true;
  }

  private pasteCopied(items: readonly BoardItem[]): void {
    if (this.closed) return;
    this.pastes++;
    const inView = itemsIn(items, this.view).length > 0;
    if (inView) this.paste(items, PASTE_STEP * this.pastes, PASTE_STEP * this.pastes);
    else this.insert(items);
  }

  pasteFrom(data: DataTransfer): boolean {
    const copied = copiedItems(data.getData("text/html"));
    if (copied?.items.length) {
      const { items, from } = copied;
      const ids = items.flatMap(picturesOf);
      const media = items.flatMap((item) => (item.kind === "media" && item.file !== NO_PICTURE ? [item.file] : []));
      // Another board holds its own pictures. They come first, so the others on this board never miss them.
      if (from && from !== this.board && ids.length + media.length && this.onForeign) void this.onForeign(from, ids, media).then(() => this.pasteCopied(items));
      else this.pasteCopied(items);
      return true;
    }
    if (this.insertWebLink(data.getData("text/plain"))) return true;
    const added = itemsFromText(data.getData("text/plain")).map((item) => (item.kind === "note" ? { ...item, author: this.signature } : item));
    this.insert(added);
    return added.length > 0;
  }

  // Camera

  /** The part of the board on the screen, in world units. */
  get view(): Box {
    const { camera } = this.surface;
    const { w, h } = this.surface.viewSize();
    return { x: camera.x, y: camera.y, w: w / camera.zoom, h: h / camera.zoom };
  }

  private viewMiddle(): Point {
    return centreOf(this.view);
  }

  zoomBy(steps: number): void {
    const { w, h } = this.surface.viewSize();
    this.surface.camera = zoomAt(this.surface.camera, { x: w / 2, y: h / 2 }, steps);
  }

  zoomReset(): void {
    this.surface.camera = zoomTo(this.surface.camera, this.surface.viewSize(), 1);
  }

  /** Shows the given items, or the whole board. */
  zoomFit(items: readonly BoardItem[] = this.surface.items): void {
    const box = unionOf(items);
    if (box) this.surface.camera = fitCamera(box, this.surface.viewSize());
  }

  // Text

  openText(id: string): void {
    this.closeText(true);
    const item = this.surface.items.find((entry) => entry.id === id);
    // Everyone may open a document, and the wide view tells who may write in it.
    if (item?.kind === "doc") {
      this.select([id]);
      return this.state.set({ doc: id });
    }
    if (item?.kind === "media" || item?.kind === "web") {
      this.select([id]);
      return this.openMedia(item);
    }
    if (this.readOnly || !item || item.locked) return;
    if (item.kind === "image") {
      this.select([id]);
      return this.showDialog("crop");
    }
    if (item.kind === "table") return this.openCell(item, this.state.get().cell ?? { row: 0, column: 0 });
    if (!hasText(item)) return;
    this.undoer.stopCapturing();
    this.learnNames();
    this.text = openTextEditor(item, beginTextEdit(this.doc, id), this.surface.overlay, (step) => {
      this.closeText(true);
      if (step === "branch" || step === "beside") this.branch(id, step === "beside");
    }, undefined, this.members ?? undefined);
    this.surface.coverText(item.kind === "note" ? null : id);
    this.refresh();
  }

  /** Plays what the page can play, and opens any other web page in a window of its own. */
  openMedia(item: BoardItem): void {
    if (item.kind === "media" ? item.file !== NO_PICTURE : item.kind === "web" && playerOf(item.url)) return this.play(item.id);
    if (item.kind === "web" && item.url) window.open(item.url, "_blank", "noopener,noreferrer");
  }

  /** Opens one cell of a table. */
  private openCell(table: TableItem, at: Cell): void {
    this.closeText(true);
    const now = this.surface.items.find((entry) => entry.id === table.id);
    if (this.readOnly || now?.kind !== "table" || now.locked) return;
    this.select([now.id]);
    const { rows } = tableLayout(now, measureText);
    const cell = { row: Math.min(at.row, rows.length - 1), column: Math.min(at.column, (rows[0] as string[]).length - 1) };
    this.state.set({ cell });
    this.undoer.stopCapturing();
    this.learnNames();
    this.text = openTextEditor(now, beginCellEdit(this.doc, now.id, cell.row, cell.column), this.surface.overlay, (step) => {
      this.closeText(true);
      if (step) this.stepCell(now.id, cell, step as CellStep);
    }, cell, this.members ?? undefined);
    this.refresh();
  }

  /** Goes on to another cell. Past the last cell, a new row begins. */
  private stepCell(id: string, { row, column }: Cell, step: CellStep): void {
    const table = this.surface.items.find((entry) => entry.id === id);
    if (table?.kind !== "table") return;
    const rows = cellsOf(table.cells);
    const [height, width] = [rows.length, (rows[0] as string[]).length];
    if (step === "below") return row + 1 < height ? this.openCell(table, { row: row + 1, column }) : undefined;
    const at = row * width + column + (step === "next" ? 1 : -1);
    if (at < 0) return;
    if (at >= height * width) {
      let added = false;
      this.step(() => {
        added = insertRow(this.doc, id, height);
        this.fitTexts([id]);
      });
      if (!added) return;
    }
    this.openCell(table, { row: Math.floor(at / width), column: at % width });
  }

  private learnNames(): void {
    void this.members?.().then((people) => people.forEach((person) => this.named.set(person.id, person)));
  }

  /** Writes whom the text of an object names. A name that left the text calls nobody. */
  private nameIn(id: string, chosen: readonly Author[]): void {
    const item = readItem(this.doc, id);
    if (!item) return;
    const text = item.kind === "table" ? item.cells : "text" in item ? item.text : "";
    for (const person of chosen) this.named.set(person.id, person);
    const before = item.named.split(" ").filter(Boolean);
    // The names of people who left the board are unknown, and so is that of this person. They stay while the text holds an @ for each.
    const unknown = before.filter((person) => !this.named.has(person)).slice(0, text.split("@").length - 1);
    const known = [...before, ...chosen.map((person) => person.id)].flatMap((person) => this.named.get(person) ?? []);
    const named = [...new Set([...unknown, ...namedIn(text, known).map((person) => person.id)])].slice(0, MAX_MENTIONS).join(" ");
    if (named !== item.named) this.write(() => updateItems(this.doc, new Map([[id, { named }]])));
  }

  /** Selects and shows those of the objects that are still on the board. Returns false when none is. */
  showAll(ids: readonly string[]): boolean {
    const wanted = new Set(ids);
    const found = this.surface.items.filter((item) => wanted.has(item.id));
    if (found.length === 0) return false;
    this.closeText(true);
    this.setTool({ name: "select" });
    this.select(found.map((item) => item.id));
    this.zoomFit(found);
    return true;
  }

  closeText(commit: boolean): void {
    const editor = this.text;
    if (!editor) return;
    // Taking the textarea away blurs it, which calls this again.
    this.text = null;
    let focused = false;
    tryWrite(() => (focused = editor.close(commit)));
    if (commit) this.nameIn(editor.id, editor.named);
    this.surface.coverText(null);
    // A removed editor drops focus to the page body, so the canvas takes it back for the keys (ADR-0036).
    if (focused) this.surface.canvas.focus({ preventScroll: true });
    this.fitTexts([editor.id]);
    this.dropBlankText(editor.id);
    this.undoer.stopCapturing();
    this.refresh();
  }

  private placeText(): void {
    const editor = this.text;
    if (!editor) return;
    const item = this.surface.items.find((entry) => entry.id === editor.id);
    if (item && item.kind !== "doc" && (hasText(item) || item.kind === "table")) editor.place(this.surface.camera, item);
    else this.closeText(false);
  }

  /** A text block is as tall as its text, and a table or a code block at least as tall. */
  private fitTexts(ids: readonly string[]): void {
    const patches = this.surface.items.flatMap((item): [string, ItemPatch][] => {
      if ((item.kind !== "text" && item.kind !== "table" && item.kind !== "code") || !ids.includes(item.id)) return [];
      return [[item.id, { h: Math.max(item.kind === "text" ? 8 : item.h, this.surface.textHeight(item)) }]];
    });
    if (patches.length) this.write(() => updateItems(this.doc, new Map(patches)));
  }

  /** A text block with no text is invisible, so it goes. */
  private dropBlankText(id: string): void {
    const item = this.surface.items.find((entry) => entry.id === id);
    if (item?.kind === "text" && item.text.trim() === "") deleteItems(this.doc, [id]);
  }

  // Presses

  pointerDown(e: PointerEvent, world: Point): void {
    if (this.gesture) return;
    this.surface.canvas.focus({ preventScroll: true });
    const steps = this.undoer.undoStack.length;
    const run = this.gestureFor(e, world);
    if (!run) return;
    this.undoer.stopCapturing();
    this.hold(e, run, steps);
  }

  pointerMove(e: PointerEvent, world: Point): void {
    if (this.gesture?.pointerId === e.pointerId) this.gesture.run.move(e, world);
  }

  pointerUp(e: PointerEvent): void {
    if (this.gesture?.pointerId !== e.pointerId) return;
    this.letGo()?.run.end?.();
    this.undoer.stopCapturing();
  }

  private letGo(): typeof this.gesture {
    const { gesture } = this;
    if (!gesture) return null;
    this.gesture = null;
    const { canvas } = this.surface;
    if (canvas.hasPointerCapture(gesture.pointerId)) canvas.releasePointerCapture(gesture.pointerId);
    this.surface.drawHelpers([], null);
    return gesture;
  }

  /** Ends a press that nobody finished, and takes back what it changed (ADR-0124). */
  cancelPress(): void {
    const gesture = this.letGo();
    this.undoer.stopCapturing();
    if (!gesture || this.undoer.undoStack.length <= gesture.steps) return;
    while (this.undoer.undoStack.length > gesture.steps) this.undoer.undo();
    // Nobody chose this, so nobody can bring it back.
    this.undoer.clear(false, true);
  }

  doubleClick(world: Point): void {
    // Two quick presses on a note are two votes.
    if (this.picked) return;
    if (this.state.get().tool.name !== "select") return;
    const item = itemAt(this.surface.items, world, PRESS_REACH / this.surface.camera.zoom);
    if (item?.kind === "table") this.openCell(item, cellUnder(item, world, measureText));
    else if (item) this.openText(item.id);
    else this.create({ kind: "note", x: world.x, y: world.y });
  }

  /** Adds an item with the last look of its kind, and starts writing in it. */
  private create(item: NewItem): void {
    let id = "";
    this.undoer.stopCapturing();
    this.write(() => (id = addItem(this.doc, { ...this.looks.get(item.kind), ...item, by: this.author, ...(item.kind === "note" ? { author: this.signature } : {}) })));
    this.settleCards([id]);
    this.setTool({ name: "select" });
    this.select([id]);
    this.openText(id);
  }

  private gestureFor(e: PointerEvent, world: Point): Gesture | null {
    this.picked = false;
    const { tool } = this.state.get();
    // The middle and right buttons pan with any tool, even over an item.
    if (e.button === 1 || e.button === 2 || tool.name === "hand" || this.spaceDown) return this.pan(e);
    if (e.button !== 0) return null;
    if (tool.name === "select") return this.press(e, world);
    if (tool.name === "connector") return this.drawConnector(e, () => this.endFor("from", world, "").patch, () => {});
    if (tool.name === "eraser") return this.erase(world);
    if (tool.name === "pen" || tool.name === "highlighter") return this.drawInk(tool.name, world);
    if (tool.name === "stamp") {
      this.placeStamp(tool.stamp, world);
      return null;
    }
    if (tool.name === "icon") {
      this.placeIcon(tool.icon, world);
      return null;
    }
    if (tool.name === "comment") {
      this.setTool({ name: "select" });
      // The board takes the keyboard on a press, so the text field opens once the pointer lifts.
      return { move: () => {}, end: () => this.onComment?.(world, itemAt(this.surface.items, world, PRESS_REACH / this.surface.camera.zoom)) };
    }
    if (tool.name === "part") {
      this.placePart(tool.part, world);
      return null;
    }
    return this.draw(tool, world);
  }

  private placeIcon({ name, path }: { name: string; path: string }, { x, y }: Point): void {
    this.add({ kind: "icon", ...this.looks.get("icon"), name: visibleName(name), path, x: x - ICON_SIZE / 2, y: y - ICON_SIZE / 2, w: ICON_SIZE, h: ICON_SIZE });
    const ids = this.selected;
    this.setTool({ name: "select" });
    this.select(ids);
  }

  private placeStamp(stamp: Stamp, { x, y }: Point): void {
    if (!isEmoji(stamp)) return;
    this.step(() => addItem(this.doc, { kind: "stamp", stamp, x: x - STAMP_SIZE / 2, y: y - STAMP_SIZE / 2, w: STAMP_SIZE, h: STAMP_SIZE }));
  }

  /** Does what a click in the middle of the view would do, for a person without a pointer. */
  private placeInMiddle(): boolean {
    const { tool } = this.state.get();
    const middle = this.viewMiddle();
    switch (tool.name) {
      case "note": case "text": case "shape": case "frame": case "card": case "table": case "code": case "doc":
        this.draw(tool, middle).end?.();
        return true;
      case "stamp":
        this.placeStamp(tool.stamp, middle);
        return true;
      case "icon":
        this.placeIcon(tool.icon, middle);
        return true;
      case "part":
        this.placePart(tool.part, middle);
        return true;
      case "comment":
        this.setTool({ name: "select" });
        this.onComment?.(middle, itemAt(this.surface.items, middle));
        return true;
      default:
        return false;
    }
  }

  /** Puts a part of a screen under the pointer. */
  private placePart(id: string, at: Point): void {
    const part = allParts().find((known) => known.id === id);
    const items = part ? partItems(part) : [];
    const box = unionOf(items);
    if (box) this.paste(items, Math.round(at.x - box.x - box.w / 2), Math.round(at.y - box.y - box.h / 2));
    const ids = this.selected;
    this.setTool({ name: "select" });
    this.select(ids);
  }

  /** Draws by hand until the pointer lifts. Shift makes a straight line. The tool stays, for the next stroke. */
  private drawInk(tool: InkTool, start: Point): Gesture {
    const look = { ...this.state.get().ink[tool], highlight: tool === "highlighter" };
    let line = [start];
    const show = () => this.surface.drawStroke(smoothLine(line), look);
    show();
    return {
      move: (e, world) => {
        const { zoom } = this.surface.camera;
        if (e.shiftKey) line = [start, world];
        // One event can hold several moves of a fast hand.
        else for (const part of e.getCoalescedEvents?.() ?? []) line.push({ x: world.x + (part.clientX - e.clientX) / zoom, y: world.y + (part.clientY - e.clientY) / zoom });
        if (!e.shiftKey) line.push(world);
        show();
      },
      end: () => this.write(() => addItem(this.doc, { kind: "ink", ...look, ...encodeInk(simplifyLine(line, INK_REACH / this.surface.camera.zoom)) })),
    };
  }

  /** Rubs out whole strokes under the pointer, and nothing else. */
  private erase(start: Point): Gesture {
    const reach = ERASER_REACH / this.surface.camera.zoom;
    let last = start;
    const rub = (to: Point) => {
      // It checks along the way, since a fast hand skips over thin strokes.
      const steps = Math.ceil(Math.hypot(to.x - last.x, to.y - last.y) / reach) || 1;
      const strokes = this.surface.items.filter((item) => item.kind === "ink" && !item.locked);
      const at = (step: number) => ({ x: last.x + ((to.x - last.x) * step) / steps, y: last.y + ((to.y - last.y) * step) / steps });
      const hit = strokes.filter((item) => Array.from({ length: steps }, (_, i) => at(i + 1)).some((point) => hitItem(item, point, reach)));
      if (hit.length) deleteItems(this.doc, hit.map((item) => item.id));
      last = to;
    };
    rub(start);
    return { move: (_, world) => rub(world) };
  }

  private pan(e: PointerEvent): Gesture {
    let last = { x: e.clientX, y: e.clientY };
    return {
      move: ({ clientX: x, clientY: y }) => {
        this.surface.camera = panBy(this.surface.camera, x - last.x, y - last.y);
        last = { x, y };
      },
    };
  }

  private press(e: PointerEvent, world: Point): Gesture | null {
    const item = itemAt(this.surface.items, world, PRESS_REACH / this.surface.camera.zoom);
    if (!item) {
      if (e.shiftKey) return this.marquee(world);
      this.select([]);
      return this.pan(e);
    }
    this.picked = this.onPick?.(item) ?? false;
    if (this.picked) return null;
    const members = withGroups(this.surface.items, [item.id]);
    if (this.readOnly) {
      this.select(members);
      return this.pan(e);
    }
    if (e.shiftKey) {
      const rest = [...this.selected].filter((id) => !members.has(id));
      this.select(this.selected.has(item.id) ? rest : [...rest, ...members]);
      return null;
    }
    const wasSelected = this.selected.has(item.id);
    const { table } = this;
    const edge = table?.id === item.id ? edgeNear(table, world, PRESS_REACH / this.surface.camera.zoom, measureText) : undefined;
    if (table && edge !== undefined) return this.moveEdge(table, edge, world);
    if (!wasSelected) this.select(members);
    // A press on one of several selected items picks it alone, unless the press turns into a drag.
    return this.drag(e, world, e.altKey, () => {
      if (wasSelected) this.select(members);
      if (item.kind !== "table" || this.selected.size !== 1) return;
      this.state.set({ cell: cellUnder(item, world, measureText) });
      this.refresh();
    });
  }

  private marquee(start: Point): Gesture {
    const before = [...this.selected];
    return {
      move: (_, world) => {
        const box = boxOf(start, world);
        const touched = itemsIn(this.surface.items, box).filter((item) => !item.locked);
        this.select([...before, ...withGroups(this.surface.items, touched.map((item) => item.id))]);
        this.surface.drawHelpers([], box);
      },
    };
  }

  private drag(e: PointerEvent, start: Point, copy: boolean, onClick: () => void): Gesture {
    const from = { x: e.clientX, y: e.clientY };
    let began = false;
    let movers: BoardItem[] = [];
    let others: BoardItem[] = [];
    const begin = () => {
      began = true;
      if (copy) this.write(() => this.select(pasteItems(this.doc, withContents(this.surface.items, this.selectedItems()), 0, 0)));
      movers = this.movers();
      const moving = new Set(movers.map((item) => item.id));
      others = itemsIn(this.surface.items, this.view).filter((item) => isBox(item) && !moving.has(item.id));
    };
    return {
      move: (event, world) => {
        if (!began && Math.hypot(event.clientX - from.x, event.clientY - from.y) < DRAG_START) return;
        if (!began) begin();
        const boxes = movers.filter(isBox);
        const box = unionOf(boxes.length ? boxes : movers);
        if (!box) return;
        let [dx, dy] = [world.x - start.x, world.y - start.y];
        // Control or Command lets the items go anywhere.
        const free = event.ctrlKey || event.metaKey;
        const grid = gridChoice();
        if (!free) [dx, dy] = [grid.place(box.x + dx) - box.x, grid.place(box.y + dy) - box.y];
        const snap = snapBox({ ...box, x: box.x + dx, y: box.y + dy }, free || grid.state.get().snap ? [] : others, SNAP_REACH / this.surface.camera.zoom);
        [dx, dy] = [dx + snap.dx, dy + snap.dy];
        this.write(() => updateItems(this.doc, new Map(movers.map((item) => [item.id, movePatch(item, dx, dy)]))));
        this.surface.drawHelpers(snap.lines, null);
      },
      end: () => {
        if (!began) onClick();
        else this.settleCards(movers.map((item) => item.id));
      },
    };
  }

  /** Starts a resize from a handle of the selection outline. */
  resize(e: PointerEvent, handle: Handle, start: Point): void {
    const movers = this.movable().filter(isBox);
    const lines = this.movable().filter((item) => item.kind === "connector");
    const from = unionOf(movers);
    if (!from || this.gesture) return;
    this.undoer.stopCapturing();
    const corner = handle.length === 2;
    const min = Math.max(...movers.map((item) => (sidesOf(item)[0] * from.w) / item.w));
    // An edge keeps to the grid as a whole object does.
    const grow = (edge: number, by: number, { ctrlKey, metaKey }: PointerEvent) => (ctrlKey || metaKey ? by : gridChoice().place(edge + by) - edge);
    const move = (event: PointerEvent, world: Point) => {
      const whole = event.shiftKey || (corner && movers.some((item) => item.kind === "text" || keepsShape(item)));
      const to = resizeBox(from, handle, grow(handle.includes("w") ? from.x : from.x + from.w, world.x - start.x, event), grow(handle.includes("n") ? from.y : from.y + from.h, world.y - start.y, event), Math.min(min, from.w), whole);
      const patches = movers.map((item): [string, ItemPatch] => {
        const next = scaleBox(item, from, to);
        const sides = sidesOf(item);
        const patch: ItemPatch = { ...next, w: clamp(next.w, sides), h: clamp(next.h, sides) };
        // A corner scales the letters of a text block, and a side only wraps them again.
        if (item.kind === "text" && corner) patch["fontSize"] = clamp((item.fontSize * to.w) / from.w, [6, 400]);
        return [item.id, patch];
      });
      // A joined end follows its object, and a loose end scales with the rest.
      const scaled = (x: number, y: number) => scaleBox({ x, y, w: 0, h: 0 }, from, to);
      for (const line of lines) {
        const [start, end] = [scaled(line.fromX, line.fromY), scaled(line.toX, line.toY)];
        patches.push([line.id, { ...(line.from ? {} : point("from", start)), ...(line.to ? {} : point("to", end)) }]);
      }
      this.write(() => updateItems(this.doc, new Map(patches)));
    };
    this.hold(e, { move, end: () => this.fitTexts(movers.map((item) => item.id)) });
  }

  /** Draws a new item. A click without a drag places one of the usual size around the pointer. */
  private draw(tool: Extract<Tool, { name: "note" | "text" | "shape" | "frame" | "card" | "table" | "code" | "doc" }>, start: Point): Gesture {
    let box: Box | null = null;
    return {
      move: (e, world) => {
        const drawn = boxOf(start, world);
        const side = Math.max(drawn.w, drawn.h);
        const square = { x: world.x < start.x ? start.x - side : start.x, y: world.y < start.y ? start.y - side : start.y, w: side, h: side };
        box = side * this.surface.camera.zoom < DRAG_START ? null : e.shiftKey ? square : drawn;
        this.surface.drawHelpers([], box);
      },
      end: () => {
        const isTape = tool.name === "shape" && tool.shape === "tape";
        const usual = isTape ? TAPE : NEW_SIZE[tool.name];
        const { place: onGrid } = gridChoice();
        const sides = sidesOf({ kind: tool.name });
        const place = box
          ? { x: onGrid(box.x), y: onGrid(box.y), w: clamp(onGrid(box.w), sides), h: tool.name === "text" ? usual.h : clamp(onGrid(box.h), sides) }
          : { w: usual.w, h: usual.h, x: onGrid(start.x - (tool.name === "text" ? 0 : usual.w / 2)), y: onGrid(start.y - usual.h / 2) };
        const count = (size: number, cell: number, most: number) => Math.max(1, Math.min(most, Math.round(size / cell)));
        if (tool.name === "shape") this.create({ kind: "shape", shape: tool.shape, ...place, ...(isTape ? TAPE.look : {}), ...(tool.shape === "classBox" ? { text: NEW_CLASS } : {}) });
        else if (tool.name === "table") {
          const row = "\t".repeat(count(place.w, CELL_SIZE.w, 20) - 1);
          this.create({ kind: "table", ...place, cells: Array.from({ length: count(place.h, CELL_SIZE.h, 100) }, () => row).join("\n") });
        } else this.create({ kind: tool.name, ...place });
      },
    };
  }

  // Keys

  /** Returns true when the key did something, so the page leaves it alone. */
  keyDown(e: KeyboardEvent): boolean {
    if (this.text) return false;
    if (e.key === " ") {
      this.spaceDown = true;
      return true;
    }
    if (e.key === "Enter" && this.placeInMiddle()) return true;
    const command = keyCommand(e, this.selected.size);
    if (command) this.run(command);
    return command !== null;
  }

  keyUp(e: KeyboardEvent): void {
    if (e.key === " ") this.spaceDown = false;
  }

  /** The board lost the keyboard, so no key is down for it. */
  releaseKeys(): void {
    this.spaceDown = false;
  }

  private run(command: KeyCommand): void {
    switch (command.do) {
      case "tool": return this.setTool(command.tool);
      case "order": return this.order(command.move);
      case "nudge": return this.nudge(command.dx, command.dy);
      case "size": return this.sizeBy(command.dw, command.dh);
      case "help": return this.showHelp(true);
      case "find":
      case "commands":
      case "talk": return this.showPanel(command.do);
      case "map": return this.showMap(!this.state.get().map);
      case "grow": return this.grow(command.side);
      case "cycle": return this.cycle(command.by);
      case "undo": return this.undo();
      case "redo": return this.redo();
      case "selectAll": return this.select(this.surface.items.filter((item) => !item.locked).map((item) => item.id));
      case "duplicate": return this.duplicate();
      case "group": return this.group();
      case "ungroup": return this.ungroup();
      case "delete": return this.deleteSelected();
      case "clear": return this.select([]);
      case "edit": return this.openText([...this.selected][0] as string);
      case "zoomIn": return this.zoomBy(2);
      case "zoomOut": return this.zoomBy(-2);
      case "zoomReset": return this.zoomReset();
      case "zoomFit": return this.zoomFit();
      case "zoomSelection": return this.zoomFit(this.selectedItems());
    }
  }

  /** Selects the next item in reading order. From no selection, it starts at the item nearest the middle of the view. */
  private cycle(by: 1 | -1): void {
    const items = [...this.surface.items].sort((a, b) => a.y - b.y || a.x - b.x);
    if (items.length === 0) return;
    const at = items.findIndex((item) => this.selected.has(item.id));
    const middle = this.viewMiddle();
    const distance = (item: BoardItem) => Math.hypot(centreOf(item).x - middle.x, centreOf(item).y - middle.y);
    const nearest = items.reduce((best, item) => (distance(item) < distance(best) ? item : best));
    const next = at < 0 ? nearest : (items[(at + by + items.length) % items.length] as BoardItem);
    this.select([next.id]);
    if (itemsIn([next], this.view).length === 0) {
      const { w, h } = this.surface.viewSize();
      const { zoom } = this.surface.camera;
      const to = centreOf(next);
      this.surface.camera = { x: to.x - w / 2 / zoom, y: to.y - h / 2 / zoom, zoom };
    }
  }
}
