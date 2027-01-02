import { useEffect, useMemo, useState } from "react";
import { whenText } from "./board-comments.ts";
import { boardLabel, findBoards, inOrder, type BoardEntry, type Order } from "./board-list.ts";
import { BoardSketch } from "./BoardSketch.tsx";
import { whyNot, type BinEntry, type FoundBoard, type HomeClient, type SpaceEntry } from "./home-client.ts";
import { Icon } from "./Icon.tsx";
import { openPlace, putInSpace, startFromFile, startNewBoard } from "./new-board.ts";
import { OwnTemplates } from "./OwnTemplates.tsx";
import type { TemplateClient } from "./own-templates.ts";
import { SpacePanel } from "./SpacePanel.tsx";

export type Remove = (board: BoardEntry) => Promise<void>;
type Change = (change: (boards: BoardEntry[] | null) => BoardEntry[] | null) => void;

const ROLES = { owner: "Owner", member: "Can edit", commenter: "Can comment", viewer: "View only" } as const;
const ORDERS: [Order, string][] = [["changed", "Last change"], ["name", "Name"], ["owner", "Owner"]];
const ORDER_KEY = "live-board:order";
/** The server searches once the person rests for this long. */
const REST_MS = 300;

const mayChange = ({ role }: SpaceEntry) => role === "owner" || role === "member";

/** What a person does to a board of theirs, by role. A browser without sign-in has no roles, and only forgets. */
function removalOf({ role }: BoardEntry, home: boolean): { act: string; ask: string } {
  if (role === "owner") return { act: "Delete", ask: home ? "Delete this board for everyone? It stays in your bin for 30 days." : "Delete this board for everyone?" };
  return role ? { act: "Leave", ask: "Leave this board? You need a new invite to come back." } : { act: "Forget", ask: "Take this board off the list? The board stays." };
}

interface CardProps {
  board: BoardEntry;
  now: number;
  spaces: readonly SpaceEntry[];
  home: HomeClient | undefined;
  onRemove: Remove;
  onChange: (patch: Partial<BoardEntry>) => void;
}

function BoardCard({ board, now, spaces, home, onRemove, onChange }: CardProps) {
  const [asking, setAsking] = useState<"remove" | "space" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { act, ask } = removalOf(board, home !== undefined);
  const label = boardLabel(board);
  const run = (work: Promise<void>, patch?: Partial<BoardEntry>) => {
    setBusy(true);
    setError(null);
    work.then(() => {
      setBusy(false);
      setAsking(null);
      if (patch) onChange(patch);
    }, (e: unknown) => {
      setBusy(false);
      setError(whyNot(e));
    });
  };
  const show = (next: typeof asking) => {
    setError(null);
    setAsking(next);
  };
  const choices = spaces.filter((space) => mayChange(space) || space.id === board.space);
  const move = (space: string) => {
    if (!home) return;
    if (space) run(home.addBoard(space, board.id), { space });
    else if (board.space) run(home.dropBoard(board.space, board.id), { space: undefined });
  };
  return (
    <li>
      <a href={`#${board.id}`} data-testid="board-card">
        {home && <BoardSketch sketch={board.sketch} />}
        <strong>{label}</strong>
        <span className="board-id">{board.owner && board.role !== "owner" ? `Owned by ${board.owner}` : board.id}</span>
        <span className="board-facts">
          {board.role && <span className="role">{ROLES[board.role]}</span>}
          {board.at > 0 ? whenText(board.at, Math.max(now, board.at)) : "Nothing on it yet"}
        </span>
      </a>
      {asking === "remove" ? (
        <div className="board-ask" role="group" aria-label={ask}>
          <p>{error ?? ask}</p>
          <button type="button" className="text-button danger" data-testid="board-remove-yes" disabled={busy} onClick={() => run(onRemove(board))}>{act}</button>
          <button type="button" className="text-button" data-testid="board-remove-no" autoFocus onClick={() => show(null)}>Keep</button>
        </div>
      ) : asking === "space" ? (
        <div className="board-ask" role="group" aria-label={`The space of ${label}`}>
          <p>{error ?? "Everyone in the space can open this board."}</p>
          <select aria-label={`The space of ${label}`} data-testid="board-space" autoFocus disabled={busy} value={board.space ?? ""} onChange={(e) => move(e.target.value)}>
            <option value="">No space</option>
            {choices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
          <button type="button" className="text-button" onClick={() => show(null)}>Close</button>
        </div>
      ) : (
        <div className="board-tools">
          {home && (
            <button
              type="button" className={`icon-button${board.starred ? " starred" : ""}`} data-testid="board-star" aria-pressed={board.starred ?? false} aria-label={`Star for ${label}`} title={board.starred ? "Take the star off" : "Star"}
              onClick={() => run(home.star(board.id, !board.starred), { starred: !board.starred })}
            >
              <Icon name="star" />
            </button>
          )}
          {home && board.role === "owner" && choices.length > 0 && (
            <button type="button" className="icon-button" data-testid="board-move" aria-label={`Space for ${label}`} title="Put in a space" onClick={() => show("space")}>
              <Icon name="space" />
            </button>
          )}
          {!board.viaSpace && (
            <button type="button" className="icon-button board-remove" data-testid="board-remove" aria-label={`${act} ${label}`} title={act} onClick={() => show("remove")}>
              <Icon name={board.role === "owner" ? "trash" : "close"} />
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** The deleted boards of the person, while they can come back. */
function Bin({ home, now, onBack }: { home: HomeClient; now: number; onBack: () => void }) {
  const [gone, setGone] = useState<BinEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    home.bin().then((found) => active && setGone(found), (e: unknown) => active && setError(whyNot(e)));
    return () => void (active = false);
  }, [home]);
  const restore = (id: string) => void home.restore(id).then(onBack, (e: unknown) => setError(whyNot(e)));
  return (
    <div data-testid="bin">
      {error && <p role="alert">{error}</p>}
      {gone?.length === 0 && <p>Your bin is empty. A board that you delete stays here for 30 days.</p>}
      <ul className="news">
        {gone?.map((board) => {
          const days = Math.max(1, Math.ceil((Date.parse(board.endsAt) - Math.max(now, Date.parse(board.deletedAt))) / 86_400_000));
          return (
            <li key={board.id} className="bin-row">
              <span><strong>{boardLabel(board)}</strong> <span className="board-id">Gone for good {days === 1 ? "within a day" : `in ${days} days`}</span></span>
              <button type="button" className="text-button strong" data-testid="bin-restore" aria-label={`Bring back ${boardLabel(board)}`} onClick={() => restore(board.id)}>Bring back</button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The boards whose objects hold the words, with the places that say them. */
function FoundOnBoards({ home, words }: { home: HomeClient; words: string }) {
  const [found, setFound] = useState<{ words: string; boards: FoundBoard[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const rest = setTimeout(() => {
      setFailed(false);
      home.search(words).then((boards) => active && setFound({ words, boards: boards.filter(({ places }) => places.length > 0) }), () => active && setFailed(true));
    }, REST_MS);
    return () => {
      active = false;
      clearTimeout(rest);
    };
  }, [home, words]);
  if (failed) return <p role="alert">The search inside your boards didn&apos;t work. Try again soon.</p>;
  if (found?.words !== words) return <p role="status">Searching inside your boards</p>;
  if (found.boards.length === 0) return <p role="status">Nothing inside your boards matches.</p>;
  return (
    <section aria-label="Inside your boards" data-testid="found-inside">
      <h3>Inside your boards</h3>
      <ul className="news">
        {found.boards.flatMap((board) =>
          board.places.map(({ item, words: text }) => (
            <li key={`${board.id} ${item}`}>
              <button type="button" data-testid="found-place" onClick={() => openPlace(board.id, item)}>
                <strong>{boardLabel(board)}</strong>
                <span className="news-words">{text}</span>
              </button>
            </li>
          )),
        )}
      </ul>
    </section>
  );
}

function keptOrder(): Order {
  try {
    const kept = localStorage.getItem(ORDER_KEY);
    return ORDERS.find(([order]) => order === kept)?.[0] ?? "changed";
  } catch {
    // A browser can refuse storage.
    return "changed";
  }
}

function keepOrder(order: Order): void {
  try {
    localStorage.setItem(ORDER_KEY, order);
  } catch {
    // The next visit then starts with the last change.
  }
}

interface ShelfProps {
  boards: readonly BoardEntry[];
  onBoards: Change;
  onRemove: Remove;
  onReload: () => void;
  home: HomeClient | undefined;
  templates: TemplateClient | undefined;
  space: string | undefined;
}

/** The boards of a person, by space and by star, with a search and the bin (ADR-0147). */
export function BoardShelf({ boards, onBoards, onRemove, onReload, home, templates, space: first }: ShelfProps) {
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState(keptOrder);
  const [view, setView] = useState(first ?? "all");
  const [spaces, setSpaces] = useState<readonly SpaceEntry[]>([]);
  const [naming, setNaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    let active = true;
    home?.spaces().then((found) => active && setSpaces(found), () => active && setError("Your spaces didn't load. Your boards are below."));
    return () => void (active = false);
  }, [home]);

  const space = spaces.find(({ id }) => id === view);
  const shelf = useMemo(() => (space ? templates?.ofSpace(space.id) : undefined), [space, templates]);
  const inView = boards.filter((board) => (view === "starred" ? board.starred : space ? board.space === space.id : true));
  const found = inOrder(findBoards(inView, search), order);
  const words = search.trim();
  const create = (name: string) => {
    setError(null);
    home?.createSpace(name).then((made) => {
      setSpaces((list) => [...list, made].sort((a, b) => a.name.localeCompare(b.name)));
      setNaming(null);
      setView(made.id);
    }, (e: unknown) => setError(whyNot(e)));
  };
  const changed = (id: string, next: SpaceEntry | null) => {
    setSpaces((list) => list.flatMap((entry) => (entry.id !== id ? [entry] : next ? [next] : [])));
    if (next) return;
    setView("all");
    onReload();
  };
  const remove = async (board: BoardEntry) => {
    await onRemove(board);
    onBoards((shown) => shown?.filter(({ id }) => id !== board.id) ?? null);
  };
  const patch = (id: string, change: Partial<BoardEntry>) => onBoards((shown) => shown?.map((board) => (board.id === id ? { ...board, ...change } : board)) ?? null);
  const startHere = (start: () => void) => {
    start();
    if (space) putInSpace(space.id);
  };
  const choose = (id: string, label: string, icon?: "star" | "space" | "trash") => (
    <button key={id} type="button" className="text-button" data-testid={`view-${icon === "space" ? "space" : id}`} aria-pressed={view === id} onClick={() => setView(id)}>
      {icon && <Icon name={icon} size={16} />} {label}
    </button>
  );
  const empty = view === "starred" ? "No board has a star. Press the star on a board to keep it here." : space ? "No board is in this space yet." : "You have no boards yet. Start one above, or open an invite link.";
  return (
    <>
      {home && (
        <div className="shelf-views" role="group" aria-label="Which boards to show">
          {choose("all", "All")}
          {choose("starred", "Starred", "star")}
          {spaces.map(({ id, name }) => choose(id, name, "space"))}
          {naming === null ? (
            <button type="button" className="text-button" data-testid="space-new" onClick={() => setNaming("")}><Icon name="plus" size={16} /> New space</button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (naming.trim()) create(naming.trim());
              }}
            >
              <input aria-label="Name of the space" placeholder="Name of the space" data-testid="space-name" autoFocus maxLength={64} value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setNaming(null)} />
              <button type="submit" className="text-button strong">Create</button>
            </form>
          )}
          {choose("bin", "Bin", "trash")}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {view === "bin" && home ? (
        <Bin
          home={home} now={now} onBack={() => {
            setView("all");
            onReload();
          }}
        />
      ) : (
        <>
          {space && home && (
            <>
              <p>
                {mayChange(space) && <button type="button" className="text-button strong" data-testid="space-board" onClick={() => startHere(startNewBoard)}>New board in {space.name}</button>}
              </p>
              {shelf && <OwnTemplates key={space.id} client={shelf} title="Templates of this space" mayRemove={mayChange(space)} search="" onPick={(name, file) => startHere(() => startFromFile(name, file))} />}
              <details className="space-details">
                <summary data-testid="space-more">People and settings of {space.name}</summary>
                <SpacePanel key={`${space.id} ${space.role}`} client={home} space={space} onChange={(next) => changed(space.id, next)} />
              </details>
            </>
          )}
          {inView.length === 0 && !search ? <p>{empty}</p> : (
            <>
              <div className="shelf-find">
                <input type="search" placeholder="Search your boards" aria-label="Search your boards" value={search} onChange={(e) => setSearch(e.target.value)} />
                <label>
                  Order by{" "}
                  <select
                    data-testid="board-order" value={order} onChange={(e) => {
                      setOrder(e.target.value as Order);
                      keepOrder(e.target.value as Order);
                    }}
                  >
                    {ORDERS.filter(([id]) => home || id !== "owner").map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
              </div>
              {found.length === 0 && <p role="status">{home ? "No board name matches." : "No board matches. Try another word."}</p>}
              <ul className="board-grid">
                {found.map((board) => <BoardCard key={board.id} board={board} now={now} spaces={spaces} home={home} onRemove={remove} onChange={(change) => patch(board.id, change)} />)}
              </ul>
              {home && words.length > 1 && <FoundOnBoards home={home} words={words} />}
            </>
          )}
        </>
      )}
    </>
  );
}
