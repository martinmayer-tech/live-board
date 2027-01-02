import { generateId, listItems, listNotes, readTitle, setNoteText, setTitle } from "board-model";
import type { Author, BoardItem, Note } from "board-model";
import { joinSpace, type Chat, type ChatDebug } from "proximity-client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { apiBaseFrom } from "./agent-tokens.ts";
import { authConfig, createUserManager, displayName, useAuth, type AuthConfig } from "./auth.ts";
import { readBoardFile } from "./board-export.ts";
import { createBoardList, createBoardRemoval, forgetBoard, recentBoards, rememberBoard, type BoardEntry } from "./board-list.ts";
import { BoardVersions } from "./board-versions.ts";
import { VersionHistory } from "./VersionHistory.tsx";
import { Icon } from "./Icon.tsx";
import { SignedOut } from "./SignedOut.tsx";
import { isShared } from "./shared-computer.ts";
import { BoardTitle } from "./BoardTitle.tsx";
import { createHomeClient, spaceInviteFromHash } from "./home-client.ts";
import { JoinSpace } from "./JoinSpace.tsx";
import { HomePage } from "./HomePage.tsx";
import { startCopy, startNewBoard, takeCopy, takeSpace, takeTemplate } from "./new-board.ts";
import { templateItems } from "./templates.ts";
import { createMemberClient } from "./board-members.ts";
import { boardNameFromHash, inviteFromHash, isHome, linkFromHash, openLink, placeFromHash, placeLink } from "./board-name.ts";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardView } from "./board-view.ts";
import { BoardMusic } from "./board-music.ts";
import { BoardSession, guestId } from "./board-session.ts";
import { HIGH_FIVE, HighFives } from "./high-five.ts";
import { pointerChoice, volumeChoice } from "./kept-choice.ts";
import { seekPlace } from "./board-place.ts";
import { WorkPanel } from "./WorkPanel.tsx";
import { BoardComments } from "./board-comments.ts";
import { GuestDoor } from "./GuestDoor.tsx";
import { createPassKeep } from "./guest-pass.ts";
import { createThreadClient } from "./thread-client.ts";
import { createTemplateClient } from "./own-templates.ts";
import { createNoticeClient } from "./board-notices.ts";
import { BoardPictures, uncachedParts } from "./board-pictures.ts";
import { addFiles, watchDrops } from "./add-pictures.ts";
import { boardIdOf } from "./board-name.ts";
import { Comments } from "./Comments.tsx";
import { SessionBar } from "./SessionBar.tsx";
import { VoteLayer } from "./vote-layer.ts";
import { ViewerLinks } from "./NotePanel.tsx";
import { StyleBar } from "./StyleBar.tsx";
import { ToolRail } from "./ToolRail.tsx";
import { KeyHelp } from "./KeyHelp.tsx";
import { ViewBar } from "./ViewBar.tsx";
import { watchClipboard } from "./clipboard.ts";
import { BoardVoice } from "./board-voice.ts";
import { screenToWorld, worldToScreen, type Camera, type Point } from "./camera.ts";
import { createCursorThrottle, CursorLayer, Peers, riseFrom } from "./cursors.ts";
import { BoardTalk } from "./board-talk.ts";
import { BoardWalks } from "./board-walks.ts";
import { createWalkClient } from "./walk-client.ts";
import { WalkPointer } from "./walk-pointer.ts";
import { WalkBar } from "./WalkBar.tsx";
import { LayersPanel } from "./LayersPanel.tsx";
import { PresentPanel } from "./PresentPanel.tsx";
import { TalkScreen } from "./TalkScreen.tsx";
import type { Stage } from "./Player.tsx";
import { FindBar } from "./FindBar.tsx";
import { Palette } from "./Palette.tsx";
import { RowsDialog } from "./RowsDialog.tsx";
import { CropDialog } from "./CropDialog.tsx";
import { PdfDialog } from "./PdfDialog.tsx";
import { MediaPanel } from "./MediaPanel.tsx";
import { saveBackup } from "./backup.ts";
import type { Command } from "./commands.ts";
import { centreOf, unionOf } from "./geometry.ts";
import { mapWasOpen } from "./small-map.ts";
import { SmallMap } from "./SmallMap.tsx";
import { TalkBar } from "./TalkBar.tsx";
import { DocWindow } from "./DocWindow.tsx";
import { titleOf } from "./plan-view.ts";
import { PlanWindow } from "./PlanWindow.tsx";
import { JoinBoard } from "./JoinBoard.tsx";
import { MembersPanel } from "./MembersPanel.tsx";
import { BOARD_START_FAILED, BOARD_START_LIMIT_MS, BOARD_STOPPED, connectionNotice, resetNoticeText, startWithin } from "./notices.ts";
import { keepsOff, RefusedPage } from "./RefusedPage.tsx";
import { proximityUrlFrom, syncUrlFrom } from "./settings.ts";
import { ticketSource } from "./space-ticket.ts";
import { createSync, useConnectionStatus, useRefusal } from "./sync.ts";
import type { PendingItem, Sync, SyncAuth } from "./sync.ts";
import { TokenPanel } from "./TokenPanel.tsx";
import { VoiceBar } from "./VoiceBar.tsx";

declare global {
  interface Window {
    /** Test hook. Reads board state without pixel checks. */
    __board?: {
      listNotes: () => Note[];
      listItems: () => BoardItem[];
      camera: () => Camera;
      setNoteText: (id: string, text: string) => void;
      remoteCursors: () => Array<{ name: string; colour: string; x: number; y: number; voice: string }>;
    };
    /** Test hook. Reads voice without audio checks by ear. */
    __voice?: {
      status: () => string;
      muted: () => boolean;
      peerId: () => string | undefined;
      people: () => Chat["people"];
      hearing: () => Chat["hearing"];
      levels: () => ReturnType<ChatDebug["levels"]> | undefined;
      targets: () => ReturnType<ChatDebug["targets"]> | undefined;
      stats: () => ReturnType<ChatDebug["stats"]>;
    };
  }
}

interface BoardProps {
  sync: Sync;
  voice: BoardVoice;
  reset: boolean;
  me: Author;
  pictures: BoardPictures;
  boardName: string;
  /** The sign-in token, for the routes of the board. Missing with sign-in off. */
  token: SyncAuth["token"] | undefined;
  /** The token of a guest, who has no account and so none of its tools (ADR-0143). */
  guestToken: SyncAuth["token"] | undefined;
  /** Runs with the name of the board, now and after each change of it. */
  onTitle: ((title: string) => void) | undefined;
  loadBoards: (() => Promise<BoardEntry[]>) | undefined;
}

function Board({ sync, voice, reset, me, pictures, boardName, token, guestToken, onTitle, loadBoards }: BoardProps) {
  const templates = useMemo(() => token && createTemplateClient(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), token), [token]);
  const hostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [itemCount, setItemCount] = useState(() => listItems(sync.doc).length);
  const [tools, setTools] = useState<{ editor: BoardEditor; session: BoardSession; comments: BoardComments; view: BoardView; peers: Peers; talk: BoardTalk; walks: BoardWalks; stage: Stage; onTimeUp: () => void } | null>(null);
  const status = useConnectionStatus(sync.provider);
  const refusal = useRefusal(sync.refusal);
  const viewOnly = useSyncExternalStore(sync.subscribeViewOnly, sync.viewOnly);
  const notice = connectionNotice(status, refusal, location.origin);
  const reapplied = useSyncExternalStore(sync.subscribeReapplied, sync.reapplied);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const [workOpen, setWorkOpen] = useState(false);
  const notices = useMemo(() => token && createNoticeClient(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), token), [token]);
  const [versions, setVersions] = useState<BoardVersions | null>(null);
  // The token function stays the same for one person, so it never restarts the board.
  const signedIn = token !== undefined || guestToken !== undefined;
  const openVersions = () => setVersions(new BoardVersions(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), boardName, me, token));
  useEffect(() => () => versions?.destroy(), [versions]);

  useEffect(() => {
    const host = hostRef.current;
    const overlay = overlayRef.current;
    if (!host || !overlay) return;
    let cancelled = false;
    let view: BoardView | undefined;
    const onItems = (items: readonly BoardItem[]) => {
      setItemCount(items.length);
      session.setItems(items);
      drawVotes();
    };
    // PixiJS comes in chunks of its own, so the page's code stays small and shows first (ADR-0021).
    const start = import("./board-view.ts").then((drawing) => {
      if (cancelled) throw new Error("The board closed before it could draw");
      return drawing.BoardView.create(host, overlay, sync.doc, onItems);
    });
    // A start past the limit shows the message, and a late success still shows the board (ADR-0020).
    const onLate = () => {
      if (!cancelled) setBoardError(BOARD_START_FAILED);
    };
    void startWithin(start, BOARD_START_LIMIT_MS, onLate).then((created) => {
      if (cancelled) {
        created.destroy();
        return;
      }
      view = created;
      setBoardError(null);
      const { editor } = created;
      editor.onPick = session.vote;
      editor.board = boardIdOf(boardName);
      editor.onForeign = async (from, ids, media) => {
        await pictures.bring(from, ids);
        const missed = await pictures.media.bring(from, media);
        if (missed) pictures.tell(`${missed === 1 ? "One video or sound" : `${missed} videos or sounds`} didn't come along. Check that you can open the board that they are on.`);
      };
      editor.onWebLink = (id, url) => void pictures.media.preview(url).then((found) => found && editor.fillWebLink(id, found));
      session.onView = (seen) => created.follow(seen);
      session.onRoom = (id) => {
        const frame = session.item(id);
        if (frame) editor.zoomFit([frame]);
      };
      walks = new BoardWalks(createWalkClient(base, boardName, pass), {
        view: () => created.visible,
        pointer: () => pointer,
        show: (seen, cursor) => {
          if (session.state.get().following) session.follow(0);
          created.follow(seen);
          walkPointer.place(cursor, created.currentCamera);
        },
        clear: () => walkPointer.place(null, created.currentCamera),
      });
      const played = walks;
      created.onOwnMove = () => {
        if (session.state.get().following) session.follow(0);
        played.pause();
      };
      const stage = { session, point: (at: Point | null) => created.onPointerWorld?.(at) };
      let covers = "";
      stopSession = session.state.subscribe(() => {
        editor.author = session.author;
        const { vote, totals } = session.state.get();
        // An open vote stays secret.
        editor.votes = vote?.open ? new Map() : totals;
        const next = coversOf(session);
        if (next !== covers) {
          covers = next;
          created.setMask(session.mask);
          drawNames();
        }
        drawVotes();
      });
      editor.author = session.author;
      editor.estimate = (task) => session.askEffort(task.id, titleOf(task));
      covers = coversOf(session);
      created.setMask(session.mask);
      session.goToRoom();
      editor.showMap(mapWasOpen(() => localStorage));
      setTools({ editor, session, comments, view: created, peers, talk, walks: played, stage, onTimeUp: () => music.chime() });
      editor.onComment = comments.begin;
      editor.members = token ? comments.members : null;
      editor.linkTo = guestToken ? null : (id) => placeLink(location.href, boardName, id);
      editor.mayComment = comments.state.get().through;
      viewThrottle.push({ x: 0, y: 0 });
      created.setPictures(pictures.bitmapOf);
      const stopPictures = pictures.state.subscribe(() => created.setPictures(pictures.bitmapOf));
      const add = (files: File[], at?: Point) => {
        if (!sync.viewOnly()) void addFiles(files, pictures, editor, at);
      };
      const stopPaste = watchClipboard(document, editor, (files) => add(files));
      const stopDrops = watchDrops(host, (files, e) => add(files, created.worldAt(e)));
      const template = takeTemplate(boardName);
      if (template) {
        setTitle(sync.doc, template.name);
        editor.insertTemplate(templateItems(template));
        editor.clearUndo();
      }
      const fill = () => {
        const copy = takeCopy(boardName);
        if (!copy) return;
        setTitle(sync.doc, copy.title);
        void readBoardFile(copy.file, pictures).then((found) => {
          if (cancelled || !found?.length) return;
          editor.insertTemplate(found);
          editor.clearUndo();
        });
      };
      // The first opening claims the board, and only a member adds pictures.
      sync.provider.on("authenticated", fill);
      if (sync.provider.isAuthenticated) fill();
      const stopFill = () => sync.provider.off("authenticated", fill);
      stopFiles = () => [stopPictures, stopPaste, stopDrops, stopFill].forEach((stop) => stop());
      created.onSurfaceLost = (lost) => setBoardError(lost ? BOARD_STOPPED : null);
      const voiceOf = (userId: string) => voice.voiceOf(userId);
      const drawCursors = (changed?: ReadonlySet<number>) => layer.render(peers.all, created.currentCamera, voiceOf, changed);
      const share = () => (pointer ? throttle.push(pointer) : viewThrottle.push({ x: 0, y: 0 }));
      let held = editor.state.get().selected;
      const stopHeld = editor.state.subscribe(() => {
        const { selected } = editor.state.get();
        if (selected !== held) share();
        held = selected;
      });
      let risen = 0;
      const stopTalk = talk.state.subscribe(() => {
        const { reaction } = talk.state.get();
        if (reaction && reaction.at !== risen) riseFrom(overlay, reaction.stamp, worldToScreen(created.currentCamera, pointer ?? centreOf(created.visible)));
        risen = reaction?.at ?? risen;
        share();
        meetHands();
      });
      const fives = new HighFives((at) => riseFrom(overlay, HIGH_FIVE, worldToScreen(created.currentCamera, at), "rising five"));
      const meetHands = () => fives.check([
        { id: peers.own, at: pointer ?? centreOf(created.visible), reaction: talk.state.get().reaction },
        ...[...peers.all.values()].map(({ clientId, cursor, reaction }) => ({ id: clientId, at: cursor, reaction })),
      ]);
      const drawNames = () => {
        layer.look = { nameless: session.state.get().nameless, pointers: pointerChoice().state.get().value === "shown" };
        editor.writer = signedIn && !layer.look.nameless ? me.name : "";
        drawCursors();
      };
      const stopPointers = pointerChoice().state.subscribe(drawNames);
      created.onPointerWorld = (world) => {
        pointer = world;
        throttle.push(world);
        voice.position.pointer(world);
      };
      voice.position.setViewCentre(() => screenToWorld(created.currentCamera, { x: host.clientWidth / 2, y: host.clientHeight / 2 }));
      created.onCameraChange = () => {
        drawCursors();
        drawVotes();
        walkPointer.draw(created.currentCamera);
        // The view goes out with the cursor. Without one, it goes out alone.
        share();
        voice.position.cameraMoved();
      };
      const stopPeers = peers.subscribe((changed) => {
        drawCursors(changed);
        meetHands();
      });
      // Without a sign-in, everyone is the same guest, so a note carries no name.
      drawNames();
      const stopMarks = voice.subscribe(() => drawCursors());
      stopCursors = () => {
        [stopPeers, stopMarks, stopHeld, stopTalk, stopPointers].forEach((stop) => stop());
        voice.position.setViewCentre(null);
      };
      // A board switch destroys the document first, so the open editor commits in the sync's flush (ADR-0055).
      stopFlush = sync.beforeDestroy(() => created.flush());
      if (import.meta.env.DEV) {
        window.__board = {
          listNotes: () => listNotes(sync.doc),
          listItems: () => listItems(sync.doc),
          camera: () => created.currentCamera,
          setNoteText: (id: string, text: string) => setNoteText(sync.doc, id, text),
          remoteCursors: () => [...peers.all.values()].flatMap(({ id, name, colour, cursor }) => (cursor ? [{ name, colour, ...cursor, voice: voiceOf(id) }] : [])),
        };
      }
    }, (error: unknown) => {
      if (cancelled) return;
      console.error("The board could not start its drawing surface", error);
      setBoardError(BOARD_START_FAILED);
    });
    const layer = new CursorLayer(overlay);
    const walkPointer = new WalkPointer(overlay);
    let walks: BoardWalks | undefined;
    const peers = new Peers(sync.provider.awareness);
    const talk = new BoardTalk();
    const music = new BoardMusic();
    const volume = volumeChoice();
    const soundOn = () => music.setVolume(Number(volume.state.get().value));
    soundOn();
    const stopVolume = volume.state.subscribe(soundOn);
    for (const press of ["pointerdown", "keydown"] as const) window.addEventListener(press, music.wake);
    const session = new BoardSession(sync.doc, sync.provider.awareness, me.id);
    session.myName = me.name;
    const playSession = () => music.play(session.state.get().music);
    const stopMusic = session.state.subscribe(playSession);
    playSession();
    const base = apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname));
    const links = token && notices && {
      board: boardIdOf(boardName),
      notices,
      people: async () => (await createMemberClient(base, boardName, token).list()).members.map(({ userId, name }) => ({ id: userId, name })),
    };
    const comments = new BoardComments(sync.doc, me, links);
    const loadFresh = () => void comments.loadFresh();
    sync.provider.on("synced", loadFresh);
    const pass = token ?? guestToken;
    const learnRole = async () => {
      // A person who can't change the board may still comment, and only the server knows.
      const role = pass && sync.viewOnly() ? await createMemberClient(base, boardName, pass).access().catch(() => null) : null;
      if (!cancelled) comments.writeThrough(pass && role === "commenter" ? createThreadClient(base, boardName, pass) : null);
    };
    const onRole = () => void learnRole();
    sync.provider.on("authenticated", onRole);
    if (sync.provider.isAuthenticated) onRole();
    const stopRole = comments.state.subscribe(() => void (view && (view.editor.mayComment = comments.state.get().through)));
    const votes = new VoteLayer(overlay, (item) => session.vote(item, -1));
    const drawVotes = () => view && votes.render(view.editor.shown.get().items, view.currentCamera, session.state.get());
    let pointer: Point | null = null;
    // Two people who follow each other would zoom out for ever, so a follower shares no view.
    const seenHere = () => (view && session.state.get().following === 0 ? view.visible : undefined);
    const send = (cursor: Point | null) => {
      const { awareness } = sync.provider;
      const { words, reaction } = talk.state.get();
      const area = view && unionOf(view.editor.state.get().selected);
      awareness?.setLocalState({
        ...awareness.getLocalState(),
        // Words need a place. Without a pointer, they show in the middle of the view.
        cursor: cursor ?? (view && (words || reaction) ? centreOf(view.visible) : null),
        view: seenHere(),
        // A straight line has no height, and a frame needs some.
        area: area ? { ...area, w: Math.max(1, area.w), h: Math.max(1, area.h) } : undefined,
        words: words || undefined,
        reaction: reaction ?? undefined,
      });
    };
    const throttle = createCursorThrottle(send);
    const viewThrottle = createCursorThrottle(() => send(null), VIEW_INTERVAL_MS);
    let stopSession = () => {};
    let stopCursors = () => {};
    let stopFlush = () => {};
    let stopFiles = () => {};
    return () => {
      cancelled = true;
      throttle.cancel();
      viewThrottle.cancel();
      stopSession();
      votes.destroy();
      session.destroy();
      sync.provider.off("synced", loadFresh);
      sync.provider.off("authenticated", onRole);
      stopRole();
      comments.destroy();
      stopCursors();
      peers.destroy();
      talk.destroy();
      walks?.destroy();
      stopVolume();
      stopMusic();
      for (const press of ["pointerdown", "keydown"] as const) window.removeEventListener(press, music.wake);
      music.destroy();
      stopFlush();
      stopFiles();
      setTools(null);
      layer.destroy();
      view?.destroy();
      if (import.meta.env.DEV) delete window.__board;
    };
  }, [sync, voice, me, pictures, boardName, signedIn, token, guestToken, notices]);

  useEffect(() => {
    if (!tools) return;
    let stop = () => {};
    const go = () => {
      const place = placeFromHash(location.hash, boardName);
      if (!place) return;
      // The address goes back to that of the board, so the same link works again.
      history.replaceState(null, "", `#${boardIdOf(boardName)}`);
      stop();
      setLost(false);
      stop = seekPlace(place, { doc: sync.doc, editor: tools.editor, comments: tools.comments, provider: sync.provider, onLost: () => setLost(true) });
    };
    go();
    window.addEventListener("hashchange", go);
    return () => {
      stop();
      window.removeEventListener("hashchange", go);
    };
  }, [tools, sync, boardName]);

  // Both lists stand in one corner.
  useEffect(() => tools?.comments.state.subscribe(() => tools.comments.state.get().listOpen && setWorkOpen(false)), [tools]);

  useEffect(() => {
    if (!tools) return;
    tools.session.setReadOnly(viewOnly);
    tools.editor.setReadOnly(viewOnly);
  }, [tools, viewOnly]);

  const toggleWork = () => {
    tools?.comments.showList(false);
    setWorkOpen(!workOpen);
  };
  /** What the page itself can do, for the command list (ADR-0152). */
  const commands: Command[] = [
    ...(guestToken ? [] : [{ id: "history", label: "Version history", icon: "history" as const, also: "restore undo", run: openVersions }]),
    ...(notices ? [{ id: "work", label: "Who did what", icon: "people" as const, also: "activity", run: toggleWork }] : []),
    { id: "comments", label: "All comments", icon: "comment", run: () => tools?.comments.showList(true) },
  ];
  return (
    <div className="board" ref={hostRef}>
      <div className="overlay" ref={overlayRef} />
      {tools && (
        <>
          {!viewOnly && <ToolRail editor={tools.editor} pictures={pictures} templates={templates} />}
          {viewOnly ? <ViewerLinks editor={tools.editor} /> : <StyleBar editor={tools.editor} />}
          <ViewBar editor={tools.editor} stage={tools.stage} pictures={pictures} snapshot={(drawing) => tools.view.snapshot(drawing)} name={`board-${boardIdOf(boardName)}`} templates={templates} title={() => readTitle(sync.doc)} onCopy={guestToken ? undefined : (file) => startCopy(readTitle(sync.doc), file)} />
          <KeyHelp editor={tools.editor} />
          <DocWindow editor={tools.editor} />
          <PlanWindow editor={tools.editor} />
          <FindBar editor={tools.editor} />
          <Palette editor={tools.editor} more={commands} loadBoards={loadBoards} />
          <RowsDialog editor={tools.editor} />
          {!viewOnly && <CropDialog editor={tools.editor} pictures={pictures} />}
          {!viewOnly && <PdfDialog editor={tools.editor} pictures={pictures} />}
          <MediaPanel editor={tools.editor} media={pictures.media} />
          <TalkBar editor={tools.editor} talk={tools.talk} />
          <PresentPanel editor={tools.editor} walks={tools.walks} />
          <LayersPanel editor={tools.editor} />
          <WalkBar walks={tools.walks} editor={tools.editor} />
          <TalkScreen editor={tools.editor} pictures={pictures} session={tools.session} peers={tools.peers} />
          <SmallMap editor={tools.editor} peers={tools.peers} />
          <Comments comments={tools.comments} editor={tools.editor} />
          {workOpen && notices && <WorkPanel client={notices} board={boardIdOf(boardName)} editor={tools.editor} onClose={() => setWorkOpen(false)} />}
          <SessionBar session={tools.session} editor={tools.editor} comments={tools.comments} onTimeUp={tools.onTimeUp}>
            <BoardTitle doc={sync.doc} readOnly={viewOnly} onTitle={onTitle}>
              {!guestToken && (
                <button type="button" className="icon-button" data-testid="history" aria-label="Version history" title="Version history" onClick={openVersions}>
                  <Icon name="history" />
                </button>
              )}
              {notices && (
                <button type="button" className="icon-button" data-testid="work-toggle" aria-label="Who did what" title="Who did what" aria-expanded={workOpen} onClick={toggleWork}>
                  <Icon name="people" />
                </button>
              )}
            </BoardTitle>
          </SessionBar>
          {versions && (
            <VersionHistory versions={versions} editor={tools.editor} pictures={pictures} readOnly={viewOnly} onClose={() => setVersions(null)} onCopy={(file) => startCopy(readTitle(sync.doc), file)} />
          )}
        </>
      )}
      {!guestToken && <VoiceBar voice={voice} awareness={sync.provider.awareness} />}
      {boardError && (
        <div className="board-error" data-testid="board-error" role="alert">
          {boardError}
        </div>
      )}
      {itemCount === 0 && !boardError && !viewOnly && <div className="empty-hint empty-more">or pick a template from the tools at the left</div>}
      {itemCount === 0 && !boardError && (
        <div className="empty-hint" data-testid="empty-hint">
          {viewOnly ? "Nothing on this board yet" : "Double-click to add a note"}
        </div>
      )}
      {notice && (
        <div className="connection-banner" data-testid="connection-banner" data-kind={notice.kind} role="alert">
          {notice.text}
        </div>
      )}
      {lost && (
        <div className="connection-banner" data-testid="lost-banner" data-kind="reset" role="status">
          The object of this link is no longer on the board. <button type="button" className="text-button" onClick={() => setLost(false)}>Close</button>
        </div>
      )}
      {reset && reapplied !== null && (
        <div className="connection-banner" data-testid="reset-banner" data-kind="reset" role="status">
          {resetNoticeText(reapplied)}
        </div>
      )}
    </div>
  );
}

interface BoardPageProps {
  boardName: string;
  auth?: SyncAuth;
  /** Runs with the board name each time the server lets the person in. */
  onOpened?: (boardName: string) => void;
  onTitle?: (title: string) => void;
  /** The boards of the person, for the command list. Undefined for a guest. */
  loadBoards?: () => Promise<BoardEntry[]>;
}

/** The voice of one board. The page joins its space once sync-server lets the person in (ADR-0103). */
function createVoice(boardName: string, auth: SyncAuth | undefined): BoardVoice {
  const base = apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname));
  return new BoardVoice(
    {
      // The voice service admits accounts only (ADR-0143).
      url: auth?.guest ? undefined : proximityUrlFrom(import.meta.env.VITE_PROXIMITY_URL),
      space: boardName,
      auth: auth && { accessToken: auth.token, ticket: ticketSource(base, boardName, auth.token), userId: auth.subject },
      debug: import.meta.env.DEV,
    },
    { joinSpace, random: Math.random },
  );
}

/** Test hooks exist in dev builds only, so the bundler drops them from production (ADR-0018). */
function useVoiceHook(voice: BoardVoice): void {
  useEffect(() => {
    // A page that offers no voice has nothing to read.
    if (!import.meta.env.DEV || !voice.view.offered) return;
    window.__voice = {
      status: () => voice.view.status,
      muted: () => voice.view.muted,
      peerId: () => voice.chat?.me.peerId,
      people: () => voice.chat?.people ?? [],
      hearing: () => voice.chat?.hearing ?? [],
      levels: () => voice.chat?.debug?.levels(),
      targets: () => voice.chat?.debug?.targets(),
      stats: () => voice.chat?.debug?.stats() ?? Promise.resolve([]),
    };
    return () => {
      delete window.__voice;
    };
  }, [voice]);
}

function BoardPage({ boardName, auth, onOpened, onTitle, loadBoards }: BoardPageProps) {
  const [sync, setSync] = useState<Sync | null>(null);
  const [reset, setReset] = useState<{ generation: number; pending: PendingItem[]; renewed: boolean } | null>(null);
  // Voice belongs to the page, not to the sync, so a history reset keeps the call (ADR-0103).
  const voice = useMemo(() => createVoice(boardName, auth), [boardName, auth]);
  useEffect(() => () => voice.close(), [voice]);
  useVoiceHook(voice);
  const pictures = useMemo(() => new BoardPictures(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), boardName, auth?.token, auth?.keepsNoCopy ? uncachedParts : undefined), [boardName, auth]);
  useEffect(() => () => pictures.destroy(), [pictures]);
  const [guest] = useState(() => guestId(() => sessionStorage, generateId));
  const [id, name] = [auth?.subject ?? guest, auth?.name ?? "Guest"];
  const me = useMemo(() => ({ id, name }), [id, name]);
  useEffect(() => {
    const created = createSync(boardName, auth, {
      pending: reset?.pending,
      onReset: (pending) => setReset((r) => ({ generation: (r?.generation ?? 0) + 1, pending, renewed: false })),
      // An expired token rebuilds the provider with no banner (ADR-0083).
      onRenew: (pending) => setReset((r) => ({ generation: (r?.generation ?? 0) + 1, pending, renewed: true })),
    });
    // The first opening of a board claims it, so a ticket before that would find no member.
    created.provider.on("authenticated", () => {
      voice.connect();
      onOpened?.(boardName);
    });
    const stopRefusal = created.refusal.subscribe(() => {
      if (keepsOff(created.refusal.reason())) voice.close();
    });
    // The effect owns the socket's lifetime, so it hands the new sync to render.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one update per board, auth or reset change
    setSync(created);
    return () => {
      stopRefusal();
      created.destroy();
    };
  }, [boardName, auth, onOpened, voice, reset?.generation, reset?.pending]);
  return sync ? <OpenBoard sync={sync} voice={voice} reset={reset !== null && !reset.renewed} me={me} pictures={pictures} boardName={boardName} token={auth?.guest ? undefined : auth?.token} guestToken={auth?.guest ? auth.token : undefined} onTitle={onTitle} loadBoards={loadBoards} /> : null;
}

/** Sends the view of a page whose pointer is elsewhere, well inside the limit of the server (ADR-0009). */
const VIEW_INTERVAL_MS = 150;
/** What the page covers on items right now. */
const coversOf = (session: BoardSession): string => `${session.state.get().round} ${session.state.get().nameless}`;

/** The board, or the page for a person whom the server keeps off it (ADR-0093). */
function OpenBoard(props: BoardProps) {
  const refusal = useRefusal(props.sync.refusal);
  if (keepsOff(refusal)) return <RefusedPage reason={refusal} onNewBoard={() => startNewBoard()} />;
  return <Board {...props} />;
}

function useHash(): [string, () => void] {
  const [hash, setHash] = useState(() => location.hash);
  const read = useCallback(() => setHash(location.hash), []);
  useEffect(() => {
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [read]);
  return [hash, read];
}

const passes = createPassKeep(() => (isShared(() => localStorage) ? sessionStorage : localStorage));

/** A board as a guest sees it, on this page or inside another site. */
function GuestBoard({ boardName, auth, embedded, signIn }: { boardName: string; auth: SyncAuth; embedded: string | undefined; signIn: (() => void) | undefined }) {
  return (
    <>
      <BoardPage key={auth.subject} boardName={boardName} auth={auth} />
      <div className="account-bar" data-testid="account-bar">
        {embedded ? (
          <a href={embedded} target="_blank" rel="noopener">Open in Live Board</a>
        ) : (
          <>
            <span data-testid="user-name">{auth.name}</span>
            {signIn && <button type="button" data-testid="sign-in" onClick={signIn}>Sign in</button>}
          </>
        )}
      </div>
    </>
  );
}

/** The board behind sign-in. Shows a Sign in button until the person has a session. */
function SignedInApp({ config }: { config: AuthConfig }) {
  const manager = useMemo(() => createUserManager(config), [config]);
  const auth = useAuth(manager);
  const [hash, readHash] = useHash();
  const boardName = boardNameFromHash(hash);
  const invite = inviteFromHash(hash);
  const link = linkFromHash(hash);
  const enterAsMember = useCallback(() => {
    history.replaceState(null, "", location.href.replace(/\?link=.*$/, ""));
    readHash();
  }, [readHash]);
  const signedIn = auth.status === "signed-in" ? auth : null;
  const [panel, setPanel] = useState<"members" | "tokens" | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const syncAuth = useMemo<SyncAuth | undefined>(
    () =>
      signedIn
        ? { token: signedIn.accessToken, onRefused: signedIn.expire, onRenewed: signedIn.onRenewed, subject: signedIn.user.profile.sub, name: displayName(signedIn.user), keepsNoCopy: isShared(() => localStorage) }
        : undefined,
    // A new user object after silent renewal keeps the same socket, which sends the new token (ADR-0092).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the user id on purpose
    [signedIn?.user.profile.sub],
  );

  const memberClient = useMemo(
    () => (syncAuth ? createMemberClient(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), boardName, syncAuth.token) : null),
    [syncAuth, boardName],
  );

  const loadBoards = useMemo(
    () => (syncAuth ? createBoardList(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), syncAuth.token) : null),
    [syncAuth],
  );

  const removeBoard = useMemo(
    () => (syncAuth ? createBoardRemoval(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), syncAuth.subject, syncAuth.token) : null),
    [syncAuth],
  );

  const notices = useMemo(
    () => (syncAuth ? createNoticeClient(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), syncAuth.token) : undefined),
    [syncAuth],
  );

  const templates = useMemo(
    () => (syncAuth ? createTemplateClient(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), syncAuth.token) : undefined),
    [syncAuth],
  );

  const home = useMemo(
    () => (syncAuth ? createHomeClient(apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), syncAuth.subject, syncAuth.token) : undefined),
    [syncAuth],
  );
  const backup = useMemo(
    () => (syncAuth ? (...[boards, options]: [Parameters<typeof saveBackup>[0], Parameters<typeof saveBackup>[3]]) => saveBackup(boards, apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname)), syncAuth.token, options) : undefined),
    [syncAuth],
  );
  const [space, setSpace] = useState<string | undefined>();
  const goHome = useCallback((joined?: string) => {
    setSpace(joined);
    history.replaceState(null, "", location.pathname);
    readHash();
  }, [readHash]);
  const open = useCallback((name: string) => {
    setOpened(name);
    const into = takeSpace(name);
    // The board stays with its owner when this fails, and the home page can move it.
    if (into) void home?.addBoard(into, boardIdOf(name)).catch(() => undefined);
  }, [home]);
  const spaceInvite = spaceInviteFromHash(hash);

  if (auth.status === "loading") return null;
  if (link) {
    return (
      <GuestDoor key={link.code} base={apiBaseFrom(syncUrlFrom(import.meta.env.VITE_SYNC_URL, location.hostname))} boardName={boardName} link={link} keep={passes} person={syncAuth} signIn={auth.status === "signed-out" ? auth.signIn : () => undefined} onMember={enterAsMember}>
        {(guest) => <GuestBoard boardName={boardName} auth={guest} embedded={link.embed ? openLink(location.href, boardName, link.code) : undefined} signIn={auth.status === "signed-out" ? auth.signIn : undefined} />}
      </GuestDoor>
    );
  }
  if (auth.status === "signed-out") {
    return <SignedOut startedElsewhere={auth.startedElsewhere} signIn={auth.signIn} />;
  }
  if (spaceInvite && home) return <JoinSpace client={home} space={spaceInvite.space} code={spaceInvite.code} onDone={goHome} />;
  if (isHome(hash) && loadBoards && removeBoard) {
    return (
      <>
        <HomePage load={loadBoards} remove={removeBoard} notices={notices} templates={templates} home={home} space={space} backup={backup} />
        <div className="account-bar" data-testid="account-bar">
          <span data-testid="user-name">{displayName(auth.user)}</span>
          <button type="button" data-testid="sign-out" onClick={auth.signOut}>
            Sign out
          </button>
        </div>
      </>
    );
  }
  const toggle = (name: "members" | "tokens") => setPanel(panel === name ? null : name);
  return (
    <>
      {invite !== null && memberClient ? (
        <JoinBoard key={hash} client={memberClient} invite={invite} onJoined={readHash} onNewBoard={() => startNewBoard()} />
      ) : (
        <BoardPage key={boardName} boardName={boardName} auth={syncAuth} onOpened={open} loadBoards={loadBoards ?? undefined} />
      )}
      <div className="account-bar" data-testid="account-bar">
        <span data-testid="user-name">{displayName(auth.user)}</span>
        <button type="button" data-testid="members-toggle" aria-expanded={panel === "members"} onClick={() => toggle("members")}>
          Share
        </button>
        <button type="button" data-testid="token-toggle" aria-expanded={panel === "tokens"} onClick={() => toggle("tokens")}>
          Agent tokens
        </button>
        <button type="button" data-testid="sign-out" onClick={auth.signOut}>
          Sign out
        </button>
      </div>
      {panel === "members" && memberClient && (
        // A list from before the person claimed or joined the board is a refusal, so an opened board loads it again.
        <MembersPanel key={`members:${boardName}:${opened === boardName}`} client={memberClient} boardName={boardName} />
      )}
      {panel === "tokens" && <TokenPanel accessToken={auth.accessToken} boardName={boardName} />}
    </>
  );
}

const config = authConfig();

const forget = ({ id }: BoardEntry) => Promise.resolve(forgetBoard(() => localStorage, id));
const loadRecent = () => Promise.resolve(recentBoards(() => localStorage));

/** The board with sign-in off, for local use. The browser then remembers the boards itself. */
function OpenApp() {
  const [hash] = useHash();
  const boardName = boardNameFromHash(hash);
  const remember = useCallback((title: string) => rememberBoard(() => localStorage, boardIdOf(boardName), title), [boardName]);
  if (isHome(hash)) return <HomePage load={loadRecent} remove={forget} />;
  return <BoardPage key={boardName} boardName={boardName} onTitle={remember} loadBoards={loadRecent} />;
}

export function App() {
  return config ? <SignedInApp config={config} /> : <OpenApp />;
}
