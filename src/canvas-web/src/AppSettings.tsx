import { useSyncExternalStore } from "react";
import { GRID_LOOKS, gridChoice, type GridLook } from "./grid-choice.ts";
import { AppInstall } from "./install-app.ts";
import { pointerChoice } from "./kept-choice.ts";
import { ThemeChoice, type Theme } from "./theme.ts";

const LABELS: Readonly<Record<Theme, string>> = { system: "Like this computer", light: "Light", dark: "Dark" };

const GRID_LABELS: Readonly<Record<GridLook, string>> = { dots: "Dots", lines: "Lines", none: "Nothing" };

let theme: ThemeChoice | undefined;
let app: AppInstall | undefined;

/** The one choice and the one install button of the page. `main.tsx` asks before the first drawing, so the page never shows in the wrong colours. */
export const appSettings = () => ({ theme: (theme ??= new ThemeChoice()), app: (app ??= new AppInstall()) });

/** The colours of the page, the grid of the board, and a button that installs the page where the browser can (ADR-0140, ADR-0144). */
export function AppSettings() {
  const { theme, app } = appSettings();
  const chosen = useSyncExternalStore(theme.state.subscribe, theme.state.get).theme;
  const { offered } = useSyncExternalStore(app.state.subscribe, app.state.get);
  const grid = gridChoice();
  const { look, snap } = useSyncExternalStore(grid.state.subscribe, grid.state.get);
  const pointers = pointerChoice();
  const shown = useSyncExternalStore(pointers.state.subscribe, pointers.state.get).value === "shown";
  return (
    <div className="app-settings">
      <label>
        Colours
        <select data-testid="theme" value={chosen} onChange={(e) => theme.choose(e.target.value as Theme)}>
          {Object.entries(LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>
        Grid
        <select data-testid="grid" value={look} onChange={(e) => grid.choose({ look: e.target.value as GridLook })}>
          {GRID_LOOKS.map((value) => <option key={value} value={value}>{GRID_LABELS[value]}</option>)}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" data-testid="grid-snap" checked={snap} onChange={(e) => grid.choose({ snap: e.target.checked })} />
        Keep objects on the grid
      </label>
      <label className="check">
        <input type="checkbox" data-testid="show-pointers" checked={shown} onChange={(e) => pointers.choose(e.target.checked ? "shown" : "hidden")} />
        Show the pointers of others
      </label>
      {offered && <button type="button" className="text-button strong" data-testid="install" onClick={() => void app.install()}>Install as an app</button>}
    </div>
  );
}
