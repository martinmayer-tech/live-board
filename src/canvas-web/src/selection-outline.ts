import { bendsOf, hasText, stretchMiddles, type ConnectorItem, type Side } from "board-model";
import { isCompact } from "./board-input.ts";
import type { BoardState } from "./board-state.ts";
import { HANDLES, type Handle } from "./geometry.ts";

const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];

/** What a press on a part of the outline starts. */
export interface OutlineActions {
  resize(e: PointerEvent, handle: Handle): void;
  link(e: PointerEvent, side: Side): void;
  moveEnd(e: PointerEvent, end: "from" | "to"): void;
  /** Moves a bend of the line, or pulls out a new one before the bend at `at` (ADR-0151). */
  moveBend(e: PointerEvent, at: number, isNew: boolean): void;
}

/** The outline around the selected items, with its handles (ADR-0113, ADR-0114). The style bar holds the actions. */
export class SelectionOutline {
  readonly element = document.createElement("div");
  private readonly ends: Record<"from" | "to", HTMLElement>;

  private readonly cell = document.createElement("span");
  private bends: HTMLElement[] = [];
  private readonly actions: OutlineActions;

  constructor(actions: OutlineActions) {
    this.actions = actions;
    this.element.className = "note-selection";
    this.element.dataset["testid"] = "note-selection";
    this.element.hidden = true;
    this.cell.className = "cell-mark";
    this.cell.dataset["testid"] = "cell-mark";
    this.element.append(this.cell);
    const grip = (className: string, testId: string, press: (e: PointerEvent) => void) => {
      const element = document.createElement("span");
      element.className = className;
      element.dataset["testid"] = testId;
      element.addEventListener("pointerdown", press);
      this.element.append(element);
      return element;
    };
    for (const handle of HANDLES) grip(`handle handle-${handle}`, `handle-${handle}`, (e) => actions.resize(e, handle));
    for (const side of SIDES) {
      const dot = grip(`link link-${side}`, `link-${side}`, (e) => actions.link(e, side));
      dot.title = "Drag to connect, or click to add a copy";
    }
    this.ends = {
      from: grip("line-end", "line-start", (e) => actions.moveEnd(e, "from")),
      to: grip("line-end", "line-end", (e) => actions.moveEnd(e, "to")),
    };
  }

  show({ selected, selectionBox: box, cellBox, zoom, readOnly }: BoardState): void {
    this.element.hidden = !box || selected.length === 0;
    if (!box || selected.length === 0) return;
    const { style, classList } = this.element;
    style.left = `${box.left}px`;
    style.top = `${box.top}px`;
    style.width = `${box.width}px`;
    style.height = `${box.height}px`;
    this.cell.hidden = !cellBox;
    if (cellBox) Object.assign(this.cell.style, { left: `${cellBox.left - box.left}px`, top: `${cellBox.top - box.top}px`, width: `${cellBox.width}px`, height: `${cellBox.height}px` });
    const only = selected.length === 1 ? selected[0] : undefined;
    const line = only?.kind === "connector" ? only : undefined;
    classList.toggle("compact", isCompact(box));
    classList.toggle("locked", readOnly || selected.every((item) => item.locked));
    classList.toggle("line", selected.every((item) => item.kind === "connector"));
    classList.toggle("one-line", !readOnly && line !== undefined);
    classList.toggle("linkable", !readOnly && only !== undefined && !line && (hasText(only) || only.kind === "table"));
    this.showBends(!readOnly && line && !line.locked ? line : undefined, zoom);
    if (!line) return;
    for (const [end, x, y] of [["from", line.startX, line.startY], ["to", line.endX, line.endY]] as const) {
      this.ends[end].style.left = `${(x - line.x) * zoom}px`;
      this.ends[end].style.top = `${(y - line.y) * zoom}px`;
    }
  }

  /** A dot on each bend, and a smaller one on each stretch between them. */
  private showBends(line: ConnectorItem | undefined, zoom: number): void {
    const dots = line ? [...stretchMiddles(line).map((at, i) => ({ at, i, isNew: true })), ...bendsOf(line.bends).map((at, i) => ({ at, i, isNew: false }))] : [];
    while (this.bends.length > dots.length) this.bends.pop()?.remove();
    while (this.bends.length < dots.length) {
      const element = document.createElement("span");
      element.addEventListener("pointerdown", (e) => this.actions.moveBend(e, Number(element.dataset["at"]), element.dataset["new"] === "true"));
      this.element.append(element);
      this.bends.push(element);
    }
    for (const [index, { at, i, isNew }] of dots.entries()) {
      const element = this.bends[index] as HTMLElement;
      element.className = isNew ? "bend bend-new" : "bend";
      element.title = isNew ? "Drag to bend the line" : "Drag to move the bend. Press twice to take it out";
      Object.assign(element.dataset, { testid: isNew ? "bend-new" : "bend", at: String(i), new: String(isNew) });
      element.style.left = `${(at.x - (line as ConnectorItem).x) * zoom}px`;
      element.style.top = `${(at.y - (line as ConnectorItem).y) * zoom}px`;
    }
  }
}
