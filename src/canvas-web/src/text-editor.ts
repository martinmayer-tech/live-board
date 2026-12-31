import { MAX_TEXT_LENGTH, type TextItem, type TextEdit } from "board-model";
import { editorBox } from "./board-input.ts";
import type { Camera } from "./camera.ts";
import { labelBox } from "./connector-line.ts";
import { FRAME_TITLE_COLOUR, LABEL_PADDING, LINE_HEIGHT } from "./item-text.ts";
import { FRAME_TITLE, frameTitleBox } from "./item-shape.ts";
import { createTextTools } from "./text-tools.ts";

const FRAME_LABEL = { fontSize: FRAME_TITLE.fontSize, textColour: FRAME_TITLE_COLOUR, align: "left", bold: false } as const;

/** Where the textarea of an item goes, in world units. */
const textBox = (item: TextItem) => (item.kind === "connector" ? labelBox(item) : item.kind === "frame" ? frameTitleBox(item) : item);

/** The textarea over the item that a person writes in. */
export interface TextEditor {
  readonly id: string;
  /** Moves the textarea with its item and the camera. */
  place(camera: Camera, item: TextItem): void;
  /** Removes the textarea, and tells whether it had the focus. With `commit`, it writes only the person's own change (ADR-0026). */
  close(commit: boolean): boolean;
}

export function openTextEditor(item: TextItem, edit: TextEdit, overlay: HTMLElement, onDone: (commit: boolean) => void): TextEditor {
  const element = document.createElement("textarea");
  element.className = item.kind === "note" ? "note-editor" : "note-editor label-editor";
  element.dataset["testid"] = "note-editor";
  element.ariaLabel = "Text";
  element.maxLength = MAX_TEXT_LENGTH;
  element.value = edit.text;
  // The name of a frame holds no marks.
  const tools = item.kind === "frame" ? undefined : createTextTools(element);
  let camera: Camera;
  let current = item;

  const fit = () => {
    const box = editorBox(camera, textBox(current));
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
    tools?.place({ left: element.offsetLeft, top: element.offsetTop, height: element.offsetHeight });
  };

  element.addEventListener("input", place);
  element.addEventListener("keydown", (e) => {
    // An input method uses Enter and Escape to end its composition, so the editor waits (ADR-0036).
    if (e.isComposing || e.keyCode === 229) return;
    if (tools?.key(e)) {
      e.preventDefault();
      place();
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onDone(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onDone(false);
    }
  });
  element.addEventListener("blur", () => onDone(true));
  overlay.append(element);
  if (tools) overlay.append(tools.element);
  return {
    id: item.id,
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
      if (commit) edit.commit(text);
      return focused;
    },
  };
}
