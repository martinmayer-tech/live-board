import { useEffect, useState } from "react";
import { findChoices, type Choice } from "./picker-data.ts";
import { loadEmoji } from "./picker-lists.ts";

const MOST = 24;

/** Finds any emoji by a word. */
export function EmojiFinder({ onPick }: { onPick: (emoji: string) => void }) {
  const [list, setList] = useState<readonly Choice[] | "failed">();
  const [search, setSearch] = useState("");
  useEffect(() => {
    let open = true;
    loadEmoji().then((emoji) => open && setList(emoji), () => open && setList("failed"));
    return () => void (open = false);
  }, []);
  const found = list && list !== "failed" && search.trim() ? findChoices(list, search, MOST) : [];
  return (
    <div className="emoji-finder" data-testid="emoji-finder">
      <input type="search" aria-label="Find an emoji" placeholder="Find an emoji" data-testid="emoji-search" value={search} onChange={(e) => setSearch(e.target.value)} />
      {list === "failed" && <p role="status">The emoji didn&apos;t load. Close this, and open it again.</p>}
      {list && list !== "failed" && search.trim() !== "" && found.length === 0 && <p role="status">Nothing has that name. Try another word.</p>}
      <div className="reactions" role="group" aria-label="Found emoji">
        {found.map(([name, , emoji]) => <button key={emoji} type="button" className="icon-button" aria-label={name} title={name} onClick={() => onPick(emoji)}>{emoji}</button>)}
      </div>
    </div>
  );
}
