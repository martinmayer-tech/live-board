import { MAX_CODE_LENGTH, MAX_TEXT_LENGTH, NO_PAINT, type Author, type TextItem, type TextEdit } from "board-model";
import { editorBox } from "./board-input.ts";
import type { Camera } from "./camera.ts";
import { labelBox } from "./connector-line.ts";
import { CODE_FONT, CODE_LINE, CODE_PADDING, codeLook } from "./code-layout.ts";
import { CARD_EDGE } from "./card-layout.ts";
import { FRAME_TITLE_COLOUR, LABEL_PADDING, LINE_HEIGHT, measureText } from "./item-text.ts";
import { CELL_PADDING, cellBox, inHead, type Cell, type TableItem } from "./table-layout.ts";
import { FRAME_TITLE, frameTitleBox } from "./item-shape.ts";
import { createNameList } from "./name-list.ts";
import { createTextTools } from "./text-tools.ts";

const FRAME_LABEL = { fontSize: FRAME_TITLE.fontSize, textColour: FRAME_TITLE_COLOUR, align: "left", bold: false } as const;

/** What a person writes in: the text of an object, or one cell of a table. */
export type Written = Exclude<TextItem, { kind: "doc" }> | TableItem;
/** Where the writing goes on in a table. */
export type CellStep = "next" | "back" | "below";
/** Where it goes on from an object: out along a new branch, or in one more beside it (ADR-0138). */
export type BranchStep = "branch" | "beside";
/** True for an object that can hold a branch. */
export const canBranch = ({ kind }: { kind: string }): boolean => kind === "note" || kind === "shape" || kind === "card" || kind === "text";
const FIRST_CELL: Cell = { row: 0, column: 0 };
const groundOf = (fill: string) => (fill === NO_PAINT ? "#ffffff" : fill);

/** Where the textarea of an item goes, in world units. */
const textBox = (item: Written, cell: Cell) => item.kind === "table" ? cellBox(item, cell, measureText) : (item.kind === "connector" ? labelBox(item) : item.kind === "frame" ? frameTitleBox(item) : item);

/** The textarea over the item that a person writes in. */
export interface TextEditor {
  readonly id: string;
  /** The members whom the person chose by name. */
  readonly named: readonly Author[];
  /** Moves the textarea with its item and the camera. */
  place(camera: Camera, item: Written): void;
  /** Removes the textarea, and tells whether it had the focus. With `commit`, it writes only the person's own change (ADR-0026). */
  close(commit: boolean): boolean;
}

/** Puts letters in place of the selection, as the keyboard would. */
function type(element: HTMLTextAreaElement, letters: string): void {
  if (element.value.length - (element.selectionEnd - element.selectionStart) + letters.length > element.maxLength) return;
  element.setRangeText(letters, element.selectionStart, element.selectionEnd, "end");
  element.dispatchEvent(new Event("input"));
}

export function openTextEditor(item: Written, edit: TextEdit, overlay: HTMLElement, onDone: (step?: CellStep | BranchStep) => void, cell = FIRST_CELL, members?: () => Promise<readonly Author[]>): TextEditor {
  const element = document.createElement("textarea");
  element.className = item.kind === "note" || item.kind === "card" ? "note-editor" : "note-editor label-editor";
  element.dataset["testid"] = "note-editor";
  element.ariaLabel = item.kind === "table" ? `Row ${cell.row + 1}, column ${cell.column + 1}` : "Text";
  element.maxLength = item.kind === "code" ? MAX_CODE_LENGTH : MAX_TEXT_LENGTH;
  if (item.kind === "code") element.spellcheck = false;
  element.value = edit.text;
  // The name of a frame holds no marks, and neither does code.
  const tools = item.kind === "frame" || item.kind === "code" ? undefined : createTextTools(element);
  const names = tools && members && createNameList(element, members);
  let camera: Camera;
  let current = item;

  const fit = () => {
    const box = editorBox(camera, textBox(current, cell));
    const { style } = element;
    style.left = `${box.left}px`;
    style.top = `${box.top}px`;
    style.width = `${box.width}px`;
    style.height = `${box.height}px`;
    if (current.kind === "note") {
      style.background = current.colour;
      style.fontSize = `${current.fontSize * camera.zoom}px`;
      style.padding = `${box.padding}px`;
      return;
    }
    if (current.kind === "card") {
      style.background = groundOf(current.fill);
      style.color = current.textColour;
      style.fontSize = `${current.fontSize * camera.zoom}px`;
      style.padding = `${box.padding}px`;
      style.paddingLeft = `${box.padding + CARD_EDGE * camera.zoom}px`;
      return;
    }
    if (current.kind === "table") {
      style.background = groundOf(current.fill);
      style.color = current.textColour;
      style.fontSize = `${current.fontSize * camera.zoom}px`;
      style.lineHeight = `${LINE_HEIGHT}`;
      style.fontWeight = inHead(current, cell.row) ? "700" : "400";
      style.padding = `${CELL_PADDING.y * camera.zoom}px ${CELL_PADDING.x * camera.zoom}px`;
      style.height = "0";
      style.height = `${Math.max(box.height, element.scrollHeight)}px`;
      return;
    }
    if (current.kind === "code") {
      const look = codeLook(current);
      style.background = look.ground;
      style.color = look.plain;
      style.fontFamily = CODE_FONT;
      style.fontSize = `${current.fontSize * camera.zoom}px`;
      style.lineHeight = `${CODE_LINE}`;
      style.wordBreak = "break-all";
      style.tabSize = "2";
      style.padding = `${CODE_PADDING * camera.zoom}px`;
      style.height = "0";
      style.height = `${Math.max(box.height, element.scrollHeight)}px`;
      return;
    }
    const label = current.kind === "frame" ? { ...current, ...FRAME_LABEL } : current;
    style.fontSize = `${label.fontSize * camera.zoom}px`;
    style.lineHeight = `${LINE_HEIGHT}`;
    style.color = label.textColour;
    style.textAlign = label.align;
    style.fontWeight = label.bold ? "700" : "400";
    style.padding = `0 ${label.kind === "frame" ? 0 : LABEL_PADDING * camera.zoom}px`;
    if (label.kind === "text") {
      style.height = "auto";
      style.height = `${Math.max(box.height, element.scrollHeight)}px`;
    } else {
      // A textarea has no vertical middle, so the padding above the text makes one.
      style.height = "0";
      const above = Math.max(0, (box.height - element.scrollHeight) / 2);
      style.height = `${box.height}px`;
      style.paddingTop = `${above}px`;
    }
  };

  const place = () => {
    fit();
    const box = { left: element.offsetLeft, top: element.offsetTop, height: element.offsetHeight };
    tools?.place(box);
    names?.place(box);
  };

  element.addEventListener("input", place);
  element.addEventListener("keydown", (e) => {
    // An input method uses Enter and Escape to end its composition, so the editor waits (ADR-0036).
    if (e.isComposing || e.keyCode === 229) return;
    if (names?.key(e) || tools?.key(e)) {
      e.preventDefault();
      place();
    } else if (item.kind === "code" && e.key === "Enter") {
      // A new line starts as far in as the one before it.
      e.preventDefault();
      const before = element.value.slice(element.value.lastIndexOf("\n", element.selectionStart - 1) + 1, element.selectionStart);
      type(element, `\n${/^\s*/.exec(before)?.[0] ?? ""}`);
    } else if (item.kind === "code" && e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      if (!e.shiftKey) type(element, "  ");
      else if (element.value.slice(0, element.selectionStart).endsWith("  ")) {
        element.setSelectionRange(element.selectionStart - 2, element.selectionEnd);
        type(element, "");
      }
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onDone(item.kind === "table" ? "below" : e.altKey && canBranch(item) ? "beside" : undefined);
    } else if (e.key === "Tab" && item.kind === "table") {
      e.preventDefault();
      onDone(e.shiftKey ? "back" : "next");
    } else if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && canBranch(item)) {
      e.preventDefault();
      onDone("branch");
    } else if (e.key === "Escape") {
      e.preventDefault();
      // Undo takes the words back, while nothing brings back words that a key threw away (ADR-0140).
      onDone();
    }
  });
  element.addEventListener("blur", () => onDone());
  overlay.append(element);
  if (tools) overlay.append(tools.element);
  if (names) overlay.append(names.element);
  return {
    id: item.id,
    named: names?.chosen ?? [],
    place(nextCamera, nextItem) {
      const first = camera === undefined;
      camera = nextCamera;
      current = nextItem;
      place();
      if (first) element.focus();
    },
    close(commit) {
      const text = element.value;
      const focused = document.activeElement === element;
      element.remove();
      tools?.element.remove();
      names?.element.remove();
      if (commit) edit.commit(text);
      return focused;
    },
  };
}
