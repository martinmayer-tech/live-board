import type { Point } from "./camera.ts";
import type { Reaction } from "board-model";

export const RAISED_HAND = "✋";
export const HIGH_FIVE = "🙌";
/** How close two raised hands meet, in board units. */
export const HAND_REACH = 260;

export interface Hand {
  id: number;
  at: Point | null | undefined;
  reaction: Reaction | null | undefined;
}

/** Finds each two raised hands that meet, once for each time that both go up (ADR-0145). */
export class HighFives {
  private readonly seen = new Set<string>();

  constructor(private readonly show: (at: Point) => void) {}

  check(people: readonly Hand[]): void {
    const up = people.flatMap(({ id, at, reaction }) => (at && reaction?.stamp === RAISED_HAND ? [{ at, key: `${id}:${reaction.at}` }] : []));
    if (up.length < 2) return;
    for (const [i, one] of up.entries()) {
      for (const other of up.slice(i + 1)) {
        const key = [one.key, other.key].sort().join(" ");
        if (this.seen.has(key) || Math.hypot(one.at.x - other.at.x, one.at.y - other.at.y) > HAND_REACH) continue;
        this.seen.add(key);
        this.show({ x: (one.at.x + other.at.x) / 2, y: (one.at.y + other.at.y) / 2 });
      }
    }
  }
}
