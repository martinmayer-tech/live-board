import { isCompact } from "./board-input.ts";
import type { BoardState } from "./board-state.ts";
import { HANDLES, type Handle } from "./geometry.ts";

/** The outline around the selected items, with its resize handles (ADR-0113). The style bar holds the actions. */
export class SelectionOutline {
  readonly element = document.createElement("div");

  constructor(onHandle: (e: PointerEvent, handle: Handle) => void) {
    this.element.className = "note-selection";
    this.element.dataset["testid"] = "note-selection";
    this.element.hidden = true;
    const handles = HANDLES.map((handle) => {
      const grip = document.createElement("span");
      grip.className = `handle handle-${handle}`;
      grip.dataset["testid"] = `handle-${handle}`;
      grip.addEventListener("pointerdown", (e) => onHandle(e, handle));
      return grip;
    });
    this.element.append(...handles);
  }

  show({ selected, selectionBox: box }: BoardState): void {
    this.element.hidden = !box || selected.length === 0;
    if (!box || selected.length === 0) return;
    const { style } = this.element;
    style.left = `${box.left}px`;
    style.top = `${box.top}px`;
    style.width = `${box.width}px`;
    style.height = `${box.height}px`;
    this.element.classList.toggle("compact", isCompact(box));
    this.element.classList.toggle("locked", selected.every((item) => item.locked));
  }
}
