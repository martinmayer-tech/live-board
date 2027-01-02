import type { Cursor } from "board-model";
import { worldToScreen, type Camera } from "./camera.ts";

/** The pointer of the person who recorded a walk, drawn over the board while it plays. */
export class WalkPointer {
  private element: HTMLElement | undefined;
  private at: Cursor | null = null;

  constructor(private readonly overlay: HTMLElement) {}

  place(at: Cursor | null, camera: Camera): void {
    this.at = at;
    this.draw(camera);
  }

  /** Keeps the pointer at its place on the board after the camera moved. */
  draw(camera: Camera): void {
    if (!this.at) {
      this.element?.remove();
      this.element = undefined;
      return;
    }
    if (!this.element) {
      this.element = document.createElement("div");
      this.element.className = "walk-pointer";
      this.element.dataset["testid"] = "walk-pointer";
      this.overlay.append(this.element);
    }
    const { x, y } = worldToScreen(camera, this.at);
    this.element.style.transform = `translate(${x}px, ${y}px)`;
  }
}
