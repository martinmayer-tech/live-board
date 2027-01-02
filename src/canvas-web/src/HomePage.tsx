import { useEffect, useState } from "react";
import { boardLabel, findBoards, type BoardEntry } from "./board-list.ts";
import { whenText } from "./board-comments.ts";
import type { Notice, NoticeClient } from "./board-notices.ts";
import { AppSettings } from "./AppSettings.tsx";
import { Icon } from "./Icon.tsx";
import { openThread, startFromFile, startNewBoard } from "./new-board.ts";
import { Preview } from "./Preview.tsx";
import { TemplateGallery } from "./TemplateGallery.tsx";
import { allTemplates, templateItems } from "./templates.ts";
import type { TemplateClient } from "./own-templates.ts";

/** One start from each kind of work, so a new person sees what a board is for. */
const FEATURED = ["start-stop-continue", "journey-map", "flowchart", "impact-effort", "mobile-app"];
const ROLES = { owner: "Owner", member: "Can edit", commenter: "Can comment", viewer: "View only" } as const;

type Remove = (board: BoardEntry) => Promise<void>;

/** What a person does to a board of theirs, by role. A browser without sign-in has no roles, and only forgets. */
function removalOf({ role }: BoardEntry): { act: string; ask: string } {
  if (role === "owner") return { act: "Delete", ask: "Delete this board for everyone?" };
  return role ? { act: "Leave", ask: "Leave this board? You need a new invite to come back." } : { act: "Forget", ask: "Take this board off the list? The board stays." };
}

function BoardCard({ board, now, onRemove }: { board: BoardEntry; now: number; onRemove: Remove }) {
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<"rest" | "busy" | "failed">("rest");
  const { act, ask } = removalOf(board);
  const remove = () => {
    setState("busy");
    onRemove(board).catch(() => setState("failed"));
  };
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
      {asking ? (
        <div className="board-ask" role="group" aria-label={ask}>
          <p>{state === "failed" ? "That didn't work. Try again soon." : ask}</p>
          <button type="button" className="text-button danger" data-testid="board-remove-yes" disabled={state === "busy"} onClick={remove}>{act}</button>
          <button type="button" className="text-button" data-testid="board-remove-no" autoFocus onClick={() => setAsking(false)}>Keep</button>
        </div>
      ) : (
        <button type="button" className="icon-button board-remove" data-testid="board-remove" aria-label={`${act} ${boardLabel(board)}`} title={act} onClick={() => setAsking(true)}>
          <Icon name={board.role === "owner" ? "trash" : "close"} />
        </button>
      )}
    </li>
  );
}

function BoardGrid({ boards, onRemove }: { boards: readonly BoardEntry[]; onRemove: Remove }) {
  const [search, setSearch] = useState("");
  const [now] = useState(() => Date.now());
  const found = findBoards(boards, search);
  if (boards.length === 0) return <p>You have no boards yet. Start one above, or open an invite link.</p>;
  return (
    <>
      <input type="search" placeholder="Search your boards" aria-label="Search your boards" value={search} onChange={(e) => setSearch(e.target.value)} />
      {found.length === 0 && <p role="status">No board matches. Try another word.</p>}
      <ul className="board-grid">{found.map((board) => <BoardCard key={board.id} board={board} now={now} onRemove={onRemove} />)}</ul>
    </>
  );
}

/** The comments that name or answer the person, on all of their boards (ADR-0137). */
function News({ client }: { client: NoticeClient }) {
  const [notices, setNotices] = useState<readonly Notice[]>([]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let active = true;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      // The boards below still help when this call fails.
      client.list().then(
        (found) => {
          if (!active) return;
          setNotices(found);
          setNow(Date.now());
        },
        () => undefined,
      );
    };
    load();
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", load);
    };
  }, [client]);
  if (notices.length === 0) return null;
  const clear = () => void client.clear().then(() => setNotices([]), () => undefined);
  return (
    <section aria-label="New for you" data-testid="news">
      <h2>New for you <span className="new-mark">{notices.length}</span></h2>
      <ul className="news">
        {notices.map((notice) => (
          <li key={`${notice.board} ${notice.message}`}>
            <button type="button" data-testid="notice" onClick={() => openThread(notice.board, notice.thread)}>
              <span><strong>{notice.author}</strong> {notice.kind === "mention" ? "named you on" : "answered you on"} <strong>{boardLabel({ id: notice.board, title: notice.title })}</strong> <span className="board-id">{whenText(Date.parse(notice.at), Math.max(now, Date.parse(notice.at)))}</span></span>
              <span className="news-words">{notice.words}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="text-button strong" data-testid="news-clear" onClick={clear}>Mark all as read</button>
    </section>
  );
}

/** Where a person starts: a new board, a template, or one of their boards (ADR-0121). */
export function HomePage({ load, remove, notices, templates }: { load: () => Promise<BoardEntry[]>; remove: Remove; notices?: NoticeClient | undefined; templates?: TemplateClient | undefined }) {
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
  const removeBoard = async (board: BoardEntry) => {
    await remove(board);
    setBoards((shown) => shown?.filter(({ id }) => id !== board.id) ?? null);
  };
  return (
    <main className="home" data-testid="home">
      <div className="home-body">
        <h1>Live Board</h1>
        {notices && <News client={notices} />}
        <section aria-label="Start">
          <h2>Start something new</h2>
          <div className="start-grid">
            <button type="button" className="template-card blank" data-testid="new-board" onClick={() => startNewBoard()}>
              <span className="blank-sheet"><Icon name="plus" size={32} /></span>
              <strong>Blank board</strong>
            </button>
            {FEATURED.flatMap((id) => allTemplates().find((template) => template.id === id) ?? []).map((template) => (
              <button key={template.id} type="button" className="template-card" data-testid={`start-${template.id}`} onClick={() => startNewBoard(template)}>
                <Preview items={templateItems(template)} />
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
          {!failed && boards && <BoardGrid boards={boards} onRemove={removeBoard} />}
        </section>
        <section aria-label="This app">
          <h2>This app</h2>
          <AppSettings />
        </section>
      </div>
      {galleryOpen && <TemplateGallery onPick={startNewBoard} onClose={() => setGalleryOpen(false)} own={templates && { client: templates, onPick: startFromFile }} />}
    </main>
  );
}
