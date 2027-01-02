import { Store } from "./board-state.ts";

type Kept = Pick<Storage, "getItem" | "setItem">;

/** One choice from a short list that a browser keeps for its next visit. */
export class KeptChoice<T extends string> {
  readonly state: Store<{ value: T }>;

  constructor(
    private readonly key: string,
    readonly values: readonly T[],
    first: T,
    private readonly storage: () => Kept = () => localStorage,
  ) {
    this.state = new Store<{ value: T }>({ value: first });
    try {
      const kept = this.storage().getItem(key);
      const known = values.find((value) => value === kept);
      if (known !== undefined) this.state.set({ value: known });
    } catch {
      // A browser without storage starts with the first choice.
    }
  }

  choose(value: T): void {
    this.state.set({ value });
    try {
      this.storage().setItem(this.key, value);
    } catch {
      // The choice then lasts until the page closes.
    }
  }
}

let pointers: KeptChoice<"shown" | "hidden"> | undefined;
/** Whether this page shows the pointers of others (ADR-0145). */
export const pointerChoice = () => (pointers ??= new KeptChoice("live-board:pointers", ["shown", "hidden"], "shown"));

export const VOLUMES = ["0", "0.25", "0.5", "0.75", "1"] as const;
let volume: KeptChoice<(typeof VOLUMES)[number]> | undefined;
/** How loud the music and the sounds of this page are. */
export const volumeChoice = () => (volume ??= new KeptChoice("live-board:volume", VOLUMES, "0.5"));
