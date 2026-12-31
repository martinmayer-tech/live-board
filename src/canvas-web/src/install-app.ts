import { Store } from "./board-state.ts";

/** The event of Chromium that lets a page offer its own button. Other browsers have an entry in their menu instead. */
interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

/** Knows whether this browser can install the page as an app, and asks for it (ADR-0140). */
export class AppInstall {
  readonly state = new Store<{ offered: boolean }>({ offered: false });
  private event: InstallEvent | null = null;

  constructor(target: Pick<Window, "addEventListener"> = window) {
    target.addEventListener("beforeinstallprompt", (event) => {
      // Without this, some browsers show a bar of their own over the board.
      event.preventDefault();
      this.offer(event as InstallEvent);
    });
    target.addEventListener("appinstalled", () => this.offer(null));
  }

  async install(): Promise<void> {
    const { event } = this;
    // The browser takes each event once, and sends another when it may ask again.
    this.offer(null);
    await event?.prompt();
  }

  private offer(event: InstallEvent | null): void {
    this.event = event;
    this.state.set({ offered: event !== null });
  }
}

/** Lets the page open without a network. The dev server has no such worker, since its files change all the time. */
export function keepPage(built: boolean, target: { serviceWorker?: Pick<ServiceWorkerContainer, "register"> } = navigator): void {
  if (!built || !target.serviceWorker) return;
  // The page works without the worker, for example in a private window of some browsers.
  target.serviceWorker.register("/sw.js").catch((error: unknown) => console.warn("The page can't open offline", error));
}
