import { STAMPS } from "board-model";
import { useEffect, useState } from "react";
import type { Tool } from "./board-state.ts";
import { loadEmoji, loadIcons } from "./picker-lists.ts";
import { findChoices, type Choice } from "./picker-data.ts";

export const STAMP_LABELS: Record<(typeof STAMPS)[number], string> = {
  "👍": "Thumbs up", "👎": "Thumbs down", "❤️": "Heart", "🎉": "Party", "⭐": "Star", "✅": "Done", "❌": "Cross", "❓": "Question",
  "🔥": "Fire", "💡": "Idea", "🚀": "Rocket", "👀": "Eyes", "😂": "Laugh", "😮": "Surprise", "🙏": "Thanks", "⚠️": "Warning",
};
/** How many choices show at once. A word then finds the rest. */
const MOST = 84;

/** What shows before a person searches, since the whole list starts with letters and arrows. */
export const START_ICONS = [
  "user", "users", "heart", "star", "flag", "target", "lightbulb", "rocket", "calendar", "clock", "map pin", "globe", "house", "building", "briefcase", "chart column", "chart line", "chart pie",
  "trending up", "trending down", "coins", "credit card", "shopping cart", "gift", "trophy", "mail", "phone", "message circle", "megaphone", "bell", "camera", "image", "video", "eighth notes",
  "file text", "folder", "book open", "pencil", "search", "settings", "wrench", "key", "lock", "shield", "bug", "code", "database", "server", "cloud", "wifi", "monitor", "smartphone",
  "circle check", "circle x", "octagon x", "info", "thumbs up", "zap", "flame", "leaf", "sun", "truck", "plane", "car",
];

interface Lists {
  emoji: readonly Choice[];
  icons: readonly Choice[];
}

/** The stamps at hand, and a search through every emoji and icon (ADR-0144). */
export function StampPanel({ onPick, chosen }: { onPick: (tool: Tool) => void; chosen: Tool }) {
  const [lists, setLists] = useState<Lists | "failed">();
  const [search, setSearch] = useState("");
  useEffect(() => {
    let open = true;
    Promise.all([loadEmoji(), loadIcons()]).then(([emoji, icons]) => open && setLists({ emoji, icons }), () => open && setLists("failed"));
    return () => void (open = false);
  }, []);
  const byName = (icons: readonly Choice[]) => START_ICONS.map((name) => icons.find(([known]) => known === name)).filter((found) => found !== undefined);
  const found = lists && lists !== "failed" ? { emoji: findChoices(lists.emoji, search, MOST), icons: search.trim() ? findChoices(lists.icons, search, MOST) : byName(lists.icons) } : undefined;
  return (
    <div className="rail-panel stamp-panel scroll-panel bar" role="group" aria-label="Stamps, emoji, and icons">
      <div className="choice-grid" role="group" aria-label="Stamps">
        {STAMPS.map((stamp) => (
          <button key={stamp} type="button" className="icon-button" data-testid={`stamp-${STAMP_LABELS[stamp].toLowerCase().replace(" ", "-")}`} aria-label={STAMP_LABELS[stamp]} title={STAMP_LABELS[stamp]} aria-pressed={chosen.name === "stamp" && chosen.stamp === stamp} onClick={() => onPick({ name: "stamp", stamp })}>
            {stamp}
          </button>
        ))}
      </div>
      <input type="search" placeholder="Find an emoji or an icon" aria-label="Find an emoji or an icon" data-testid="choice-search" value={search} onChange={(e) => setSearch(e.target.value)} />
      {!found && <p role="status">{lists === "failed" ? "The lists didn't load. Close this panel, and open it again." : "One moment"}</p>}
      {found && found.icons.length + found.emoji.length === 0 && <p role="status">Nothing has that name. Try another word.</p>}
      {found && found.icons.length > 0 && (
        <div className="choice-grid" role="group" aria-label="Icons" data-testid="icon-choices">
          {found.icons.map(([name, , path]) => (
            <button key={name} type="button" className="icon-button" aria-label={name} title={name} onClick={() => onPick({ name: "icon", icon: { name, path } })}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
            </button>
          ))}
        </div>
      )}
      {found && found.emoji.length > 0 && (
        <div className="choice-grid" role="group" aria-label="Emoji" data-testid="emoji-choices">
          {found.emoji.map(([name, , emoji]) => (
            <button key={emoji} type="button" className="icon-button" aria-label={name} title={name} onClick={() => onPick({ name: "stamp", stamp: emoji })}>
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
