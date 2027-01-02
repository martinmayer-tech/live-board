import { useEffect, useState } from "react";
import { BackupPanel, type BackupProps } from "./BackupPanel.tsx";
import { boardLabel, type BoardEntry } from "./board-list.ts";
import { BoardShelf, type Remove } from "./BoardShelf.tsx";
import type { HomeClient } from "./home-client.ts";
import { whenText } from "./board-comments.ts";
import { NEWS, type Notice, type NoticeClient } from "./board-notices.ts";
import { AppSettings } from "./AppSettings.tsx";
import { Icon } from "./Icon.tsx";
import { openPlace, startFromFile, startNewBoard } from "./new-board.ts";
import { MailChoice } from "./MailChoice.tsx";
import { Preview } from "./Preview.tsx";
import { TemplateGallery } from "./TemplateGallery.tsx";
import { allTemplates, templateItems } from "./templates.ts";
import type { TemplateClient } from "./own-templates.ts";

/** One start from each kind of work, so a new person sees what a board is for. */
const FEATURED = ["start-stop-continue", "journey-map", "flowchart", "impact-effort", "mobile-app"];

/** What calls or answers the person, on all of their boards (ADR-0137). */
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
            <button type="button" data-testid="notice" onClick={() => openPlace(notice.board, notice.thread)}>
              <span><strong>{notice.author}</strong> {NEWS[notice.kind]} <strong>{boardLabel({ id: notice.board, title: notice.title })}</strong> <span className="board-id">{whenText(Date.parse(notice.at), Math.max(now, Date.parse(notice.at)))}</span></span>
              <span className="news-words">{notice.words}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="text-button strong" data-testid="news-clear" onClick={clear}>Mark all as read</button>
    </section>
  );
}

interface HomePageProps {
  load: () => Promise<BoardEntry[]>;
  remove: Remove;
  notices?: NoticeClient | undefined;
  templates?: TemplateClient | undefined;
  /** Spaces, stars, the bin, and the search. Undefined without a sign-in. */
  home?: HomeClient | undefined;
  /** The space that shows first. */
  space?: string | undefined;
  /** Packs all boards into one file. Undefined without a sign-in. */
  backup?: BackupProps["save"];
}

/** Where a person starts: a new board, a template, or one of their boards (ADR-0121). */
export function HomePage({ load, remove, notices, templates, home, space, backup }: HomePageProps) {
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
          {!failed && boards && <BoardShelf boards={boards} onBoards={setBoards} onRemove={remove} onReload={again} home={home} templates={templates} space={space} />}
        </section>
        {notices && <MailChoice client={notices} />}
        <BackupPanel boards={boards ?? []} save={backup} />
        <section aria-label="This app">
          <h2>This app</h2>
          <AppSettings />
        </section>
      </div>
      {galleryOpen && <TemplateGallery onPick={startNewBoard} onClose={() => setGalleryOpen(false)} own={templates && { client: templates, onPick: startFromFile }} />}
    </main>
  );
}
