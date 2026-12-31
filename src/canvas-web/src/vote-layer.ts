import type { BoardItem } from "board-model";
import { worldToScreen, type Camera } from "./camera.ts";
import type { SessionView } from "./board-session.ts";

/** Shows the dots of a vote on their items, as DOM elements over the board. */
export class VoteLayer {
  private readonly badges = new Map<string, HTMLButtonElement>();

  constructor(
    private readonly overlay: HTMLElement,
    private readonly takeBack: (item: BoardItem) => void,
  ) {}

  /** During a vote it shows the person's own dots, so nobody follows the crowd. After it, it shows them all. */
  render(items: readonly BoardItem[], camera: Camera, { vote, mine, totals }: SessionView): void {
    const counts = vote ? (vote.open ? mine : totals) : new Map<string, number>();
    const live = new Set<string>();
    for (const item of items) {
      const dots = counts.get(item.id);
      if (!dots) continue;
      live.add(item.id);
      const badge = this.badges.get(item.id) ?? this.create(item.id);
      const at = worldToScreen(camera, { x: item.x + item.w, y: item.y });
      badge.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`;
      const text = String(dots);
      if (badge.textContent !== text) badge.textContent = text;
      badge.disabled = !vote?.open;
      badge.onclick = () => this.takeBack(item);
      const label = vote?.open ? `Your dots: ${dots}. Take one back` : `Dots: ${dots}`;
      badge.ariaLabel = label;
      badge.title = label;
    }
    for (const [id, badge] of this.badges) {
      if (live.has(id)) continue;
      badge.remove();
      this.badges.delete(id);
    }
  }

  destroy(): void {
    for (const badge of this.badges.values()) badge.remove();
    this.badges.clear();
  }

  private create(id: string): HTMLButtonElement {
    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "vote-badge";
    badge.dataset["testid"] = "vote-badge";
    this.overlay.append(badge);
    this.badges.set(id, badge);
    return badge;
  }
}
