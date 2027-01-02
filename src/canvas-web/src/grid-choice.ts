import { GRID_SPACING } from "./board-input.ts";
import { Store } from "./board-state.ts";

export const GRID_LOOKS = ["dots", "lines", "none"] as const;
export type GridLook = (typeof GRID_LOOKS)[number];
/** Half of what the eye sees, so an object can sit between two marks. */
export const SNAP_STEP = GRID_SPACING / 2;

const KEY = "live-board:grid";
type Kept = Pick<Storage, "getItem" | "setItem">;

/** What lies under the board, and whether objects keep to it. A browser keeps both for its next visit (ADR-0144). */
export class GridChoice {
  readonly state = new Store<{ look: GridLook; snap: boolean }>({ look: "dots", snap: false });

  constructor(private readonly storage: () => Kept = () => localStorage) {
    try {
      const [look, snap] = (this.storage().getItem(KEY) ?? "").split(" ");
      if (GRID_LOOKS.includes(look as GridLook)) this.state.set({ look: look as GridLook, snap: snap === "snap" });
    } catch {
      // A browser without storage starts with dots.
    }
  }

  choose(change: Partial<{ look: GridLook; snap: boolean }>): void {
    this.state.set(change);
    const { look, snap } = this.state.get();
    try {
      this.storage().setItem(KEY, `${look} ${snap ? "snap" : "free"}`);
    } catch {
      // The choice then lasts until the page closes.
    }
  }

  /** The nearest place on the grid, or the same place while objects go anywhere. */
  readonly place = (value: number): number => (this.state.get().snap ? Math.round(value / SNAP_STEP) * SNAP_STEP : value);
}

let choice: GridChoice | undefined;
/** The one choice of the page. */
export const gridChoice = (): GridChoice => (choice ??= new GridChoice());
