import { Store } from "./board-state.ts";

export const THEMES = ["system", "light", "dark"] as const;
/** `system` follows the computer. */
export type Theme = (typeof THEMES)[number];

const KEY = "live-board:theme";
const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);

type Kept = Pick<Storage, "getItem" | "setItem">;
interface Page {
  root: { dataset: DOMStringMap };
  storage: () => Kept;
  /** Reports a change that another tab made. */
  onStorage: (listener: () => void) => void;
}

const browser = (): Page => ({ root: document.documentElement, storage: () => localStorage, onStorage: (listener) => window.addEventListener("storage", listener) });

/** The colours of the page, which a browser keeps for its next visit (ADR-0140). */
export class ThemeChoice {
  readonly state = new Store<{ theme: Theme }>({ theme: "system" });

  constructor(private readonly page: Page = browser()) {
    this.read();
    page.onStorage(() => this.read());
  }

  choose(theme: Theme): void {
    try {
      this.page.storage().setItem(KEY, theme);
    } catch {
      // A browser without storage still shows the choice until the page closes.
    }
    this.show(theme);
  }

  private read(): void {
    let kept: string | null = null;
    try {
      kept = this.page.storage().getItem(KEY);
    } catch {
      // Then the page follows the computer.
    }
    this.show(isTheme(kept) ? kept : "system");
  }

  private show(theme: Theme): void {
    if (theme === "system") delete this.page.root.dataset["theme"];
    else this.page.root.dataset["theme"] = theme;
    this.state.set({ theme });
  }
}
