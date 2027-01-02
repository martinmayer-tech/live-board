import { SHAPES } from "board-model";
import type { BoardEditor } from "./board-editor.ts";
import { boardLabel, findBoards, type BoardEntry } from "./board-list.ts";
import { describeSelection } from "./describe-items.ts";
import { findItems, plain } from "./find-items.ts";
import type { IconName } from "./Icon.tsx";
import { startNewBoard } from "./new-board.ts";
import { tasksOf } from "./plan-view.ts";
import { isFrame } from "./prototype.ts";
import { SHAPE_LABELS } from "./shape-labels.ts";
import { TOOLS } from "./tool-list.ts";

/** One thing that the command list can do (ADR-0152). */
export interface Command {
  id: string;
  label: string;
  /** Its key on the board. */
  keys?: string;
  icon?: IconName;
  /** More words that find it. */
  also?: string;
  run: () => void;
}

export interface CommandGroup {
  title: string;
  commands: Command[];
}

const MOST_OBJECTS = 8;
const MOST_BOARDS = 8;

/** What a person can do on this board now. A command that has nothing to work on stays out. */
export function commandsOf(editor: BoardEditor, more: readonly Command[] = [], hasBoards = false): Command[] {
  const { readOnly, selected, canUndo, canRedo, map } = editor.state.get();
  const { items } = editor.shown.get();
  const edits: (Command | false)[] = readOnly ? [] : [
    ...TOOLS.map(({ tool, label, keys, icon }) => ({ id: `tool-${tool.name}`, label, keys, icon, also: "tool add draw", run: () => editor.setTool(tool) })),
    { id: "tool-pen", label: "Pen", keys: "P", icon: "pen", also: "draw ink", run: () => editor.setTool({ name: "pen" }) },
    { id: "tool-highlighter", label: "Highlighter", keys: "M", icon: "highlighter", also: "draw ink marker", run: () => editor.setTool({ name: "highlighter" }) },
    { id: "tool-eraser", label: "Eraser", keys: "E", icon: "eraser", run: () => editor.setTool({ name: "eraser" }) },
    { id: "templates", label: "Templates", icon: "templates", run: () => editor.showDialog("gallery") },
    { id: "diagram", label: "Diagram from text", icon: "connector", also: "mermaid plantuml", run: () => editor.showDialog("diagram") },
    { id: "web", label: "Web page", icon: "web", also: "link url address video youtube embed", run: () => editor.showDialog("web") },
    { id: "voice", label: "Voice note", icon: "record", also: "record sound audio microphone", run: () => editor.showDialog("voice") },
    selected.length === 1 && selected[0]?.kind === "image" && !selected[0].locked && { id: "crop", label: "Crop the picture", icon: "crop", also: "cut corners circle", run: () => editor.showDialog("crop") },
    { id: "list", label: "Notes from a list", icon: "note", also: "bulk paste", run: () => editor.showDialog("list") },
    canUndo && { id: "undo", label: "Undo", keys: "Ctrl + Z", icon: "undo", run: () => editor.undo() },
    canRedo && { id: "redo", label: "Redo", keys: "Ctrl + Shift + Z", icon: "redo", run: () => editor.redo() },
    ...(selected.length ? ([
      { id: "duplicate", label: "Duplicate the selection", keys: "Ctrl + D", icon: "copy", run: () => editor.duplicate() },
      { id: "delete", label: "Delete the selection", keys: "Delete", icon: "trash", also: "remove", run: () => editor.deleteSelected() },
      { id: "lock", label: "Lock the selection", icon: "lock", run: () => editor.lock(true) },
      { id: "front", label: "Bring to the front", icon: "front", run: () => editor.order("front") },
      { id: "back", label: "Send to the back", icon: "back", run: () => editor.order("back") },
    ] as const) : []),
    ...(selected.length > 1 ? ([
      { id: "group", label: "Group the selection", keys: "Ctrl + G", icon: "group", run: () => editor.group() },
      { id: "tidy", label: "Tidy up the selection", icon: "tidy", also: "align grid arrange", run: () => editor.tidy() },
    ] as const) : []),
    ...SHAPES.map((shape) => ({ id: `shape-${shape}`, label: `Shape: ${SHAPE_LABELS[shape]}`, icon: "shapes" as const, also: "tool add", run: () => editor.setTool({ name: "shape", shape }) })),
  ];
  const views: (Command | false)[] = [
    { id: "find", label: readOnly ? "Find words" : "Find and replace words", keys: "Ctrl + F", icon: "find", also: "search", run: () => editor.showPanel("find") },
    { id: "share", label: "Save as a file", icon: "download", also: "export share pdf png svg csv json", run: () => editor.showPanel("share") },
    { id: "fit", label: "Show the whole board", keys: "1", icon: "fit", also: "zoom", run: () => editor.zoomFit() },
    selected.length > 0 && { id: "zoom-selection", label: "Show the selection", keys: "2", icon: "fit", also: "zoom", run: () => editor.zoomFit(editor.selectedItems()) },
    { id: "zoom-reset", label: "Zoom to 100%", keys: "0", icon: "fit", run: () => editor.zoomReset() },
    { id: "zoom-in", label: "Zoom in", keys: "+", icon: "plus", run: () => editor.zoomBy(2) },
    { id: "zoom-out", label: "Zoom out", keys: "-", icon: "minus", run: () => editor.zoomBy(-2) },
    { id: "map", label: map ? "Hide the small map" : "Show the small map", keys: "3", icon: "map", run: () => editor.showMap(!map) },
    { id: "layers", label: "Layers", icon: "layers", run: () => editor.showPanel("layers") },
    { id: "present", label: "Slides and walks", icon: "slides", also: "present follow record", run: () => editor.showPanel("present") },
    items.some(isFrame) && { id: "play", label: "Play the frames", icon: "play", also: "prototype", run: () => editor.showDialog("play") },
    ...(tasksOf(items).length ? ([
      { id: "plan-lanes", label: "Plan: lanes", icon: "plan", also: "kanban tasks", run: () => editor.showPlan("lanes") },
      { id: "plan-table", label: "Plan: table", icon: "plan", also: "tasks", run: () => editor.showPlan("table") },
      { id: "plan-time", label: "Plan: timeline", icon: "plan", also: "gantt tasks dates", run: () => editor.showPlan("time") },
    ] as const) : []),
    { id: "talk", label: "Say or react", keys: "/", icon: "react", also: "chat emoji", run: () => editor.showPanel("talk") },
    { id: "keys", label: "Keys and colours", keys: "?", icon: "keyboard", also: "help shortcuts dark settings", run: () => editor.showHelp(true) },
  ];
  // A guest owns no boards.
  const places: Command[] = hasBoards ? [
    { id: "new-board", label: "New board", icon: "plus", run: () => startNewBoard() },
    { id: "home", label: "All boards", icon: "home", also: "home", run: () => void (location.hash = "") },
  ] : [];
  return [...edits, ...views, ...more, ...places].filter((command) => command !== false);
}

/** How well a command fits the words: lower is better, and undefined is no fit at all. */
function fit({ label, also = "" }: Command, words: readonly string[]): number | undefined {
  const [name, rest] = [plain(label), plain(also)];
  let worst = 0;
  for (const word of words) {
    const at = ` ${name}`.indexOf(` ${word}`);
    const score = at === 0 ? 0 : at > 0 ? 1 : name.includes(word) ? 2 : rest.includes(word) ? 3 : undefined;
    if (score === undefined) return undefined;
    worst = Math.max(worst, score);
  }
  return worst;
}

/** The commands, the objects, and the boards that fit the words. Without words it holds the commands alone. */
export function searchCommands(editor: BoardEditor, commands: readonly Command[], boards: readonly BoardEntry[], query: string): CommandGroup[] {
  const words = plain(query).split(" ").filter(Boolean);
  const fits = commands.flatMap((command) => {
    const score = fit(command, words);
    return score === undefined ? [] : [{ command, score }];
  });
  const { items } = editor.shown.get();
  const objects = words.length === 0 ? [] : findItems(items, query).slice(0, MOST_OBJECTS);
  const found = words.length === 0 ? [] : findBoards(boards.map((board) => ({ ...board, title: boardLabel(board) })), query).slice(0, MOST_BOARDS);
  return [
    { title: "Actions", commands: fits.sort((a, b) => a.score - b.score).map(({ command }) => command) },
    { title: "On this board", commands: objects.map((item) => ({ id: `item-${item.id}`, label: describeSelection([item], items), run: () => editor.show(item.id) })) },
    { title: "Boards", commands: found.map((board) => ({ id: `board-${board.id}`, label: board.title, run: () => void (location.hash = board.id) })) },
  ].filter((group) => group.commands.length > 0);
}
