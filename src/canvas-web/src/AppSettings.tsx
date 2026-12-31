import { useSyncExternalStore } from "react";
import { AppInstall } from "./install-app.ts";
import { ThemeChoice, type Theme } from "./theme.ts";

const LABELS: Readonly<Record<Theme, string>> = { system: "Like this computer", light: "Light", dark: "Dark" };

let theme: ThemeChoice | undefined;
let app: AppInstall | undefined;

/** The one choice and the one install button of the page. `main.tsx` asks before the first drawing, so the page never shows in the wrong colours. */
export const appSettings = () => ({ theme: (theme ??= new ThemeChoice()), app: (app ??= new AppInstall()) });

/** The colours of the page, and a button that installs it where the browser can (ADR-0140). */
export function AppSettings() {
  const { theme, app } = appSettings();
  const chosen = useSyncExternalStore(theme.state.subscribe, theme.state.get).theme;
  const { offered } = useSyncExternalStore(app.state.subscribe, app.state.get);
  return (
    <div className="app-settings">
      <label>
        Colours
        <select data-testid="theme" value={chosen} onChange={(e) => theme.choose(e.target.value as Theme)}>
          {Object.entries(LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {offered && <button type="button" className="text-button strong" data-testid="install" onClick={() => void app.install()}>Install as an app</button>}
    </div>
  );
}
