import { useEffect, useState } from "react";
import { boardLabel, findBoards, type BoardEntry } from "./board-list.ts";
import { whenText } from "./board-comments.ts";
import { Icon } from "./Icon.tsx";
import { startNewBoard } from "./new-board.ts";
import { Preview, TemplateGallery } from "./TemplateGallery.tsx";
import { allTemplates } from "./templates.ts";

/** One start from each kind of work, so a new person sees what a board is for. */
const FEATURED = ["start-stop-continue", "journey-map", "flowchart", "impact-effort", "mobile-app"];
const ROLES = { owner: "Owner", member: "Can edit", viewer: "View only" } as const;

function BoardCard({ board, now }: { board: BoardEntry; now: number }) {
  return (
    <li>
      <a href={`#${board.id}`} data-testid="board-card">
        <strong>{boardLabel(board)}</strong>
        <span className="board-id">{board.id}</span>
        <span className="board-facts">
          {board.role && <span className="role">{ROLES[board.role]}</span>}
          {board.at > 0 ? whenText(board.at, Math.max(now, board.at)) : "Nothing on it yet"}
        </span>
      </a>
    </li>
  );
}

function BoardGrid({ boards }: { boards: readonly BoardEntry[] }) {
  const [search, setSearch] = useState("");
  const [now] = useState(() => Date.now());
  const found = findBoards(boards, search);
  if (boards.length === 0) return <p>You have no boards yet. Start one above, or open an invite link.</p>;
  return (
    <>
      <input type="search" placeholder="Search your boards" aria-label="Search your boards" value={search} onChange={(e) => setSearch(e.target.value)} />
      {found.length === 0 && <p role="status">No board matches. Try another word.</p>}
      <ul className="board-grid">{found.map((board) => <BoardCard key={board.id} board={board} now={now} />)}</ul>
    </>
  );
}

/** Where a person starts: a new board, a template, or one of their boards (ADR-0121). */
export function HomePage({ load }: { load: () => Promise<BoardEntry[]> }) {
  const [boards, setBoards] = useState<BoardEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(false);
  useEffect(() => {
    let active = true;
    load().then(
      (found) => active && setBoards(found),
      () => active && setFailed(true),
    );
    return () => void (active = false);
  }, [load, attempt]);
  const again = () => {
    setFailed(false);
    setAttempt(attempt + 1);
  };
  return (
    <main className="home" data-testid="home">
      <div className="home-body">
        <h1>Live Board</h1>
        <section aria-label="Start">
          <h2>Start something new</h2>
          <div className="start-grid">
            <button type="button" className="template-card blank" data-testid="new-board" onClick={() => startNewBoard()}>
              <span className="blank-sheet"><Icon name="plus" size={32} /></span>
              <strong>Blank board</strong>
            </button>
            {FEATURED.flatMap((id) => allTemplates().find((template) => template.id === id) ?? []).map((template) => (
              <button key={template.id} type="button" className="template-card" data-testid={`start-${template.id}`} onClick={() => startNewBoard(template)}>
                <Preview template={template} />
                <strong>{template.name}</strong>
              </button>
            ))}
          </div>
          <button type="button" className="text-button strong" data-testid="all-templates" onClick={() => setGalleryOpen(true)}>All templates</button>
        </section>
        <section aria-label="Your boards">
          <h2>Your boards</h2>
          {failed && <p role="alert">Your boards didn&apos;t load. <button type="button" className="text-button strong" onClick={again}>Try again</button></p>}
          {!failed && !boards && <p role="status">Loading your boards</p>}
          {!failed && boards && <BoardGrid boards={boards} />}
        </section>
      </div>
      {galleryOpen && <TemplateGallery onPick={startNewBoard} onClose={() => setGalleryOpen(false)} />}
    </main>
  );
}
