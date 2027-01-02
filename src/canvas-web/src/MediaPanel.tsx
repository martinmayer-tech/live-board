import { siteOf, type ElementOf } from "board-model";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { BoardEditor } from "./board-editor.ts";
import type { BoardMedia } from "./board-media.ts";
import { Icon } from "./Icon.tsx";
import { playerOf } from "./known-players.ts";

/** Plays a video, a sound, or a page of a known site beside the board, which stays in use (ADR-0153). */
export function MediaPanel({ editor, media }: { editor: BoardEditor; media: BoardMedia }) {
  const { playing } = useSyncExternalStore(editor.state.subscribe, editor.state.get);
  const { items } = useSyncExternalStore(editor.shown.subscribe, editor.shown.get);
  const item = playing === null ? undefined : items.find(({ id }) => id === playing);
  const gone = playing !== null && item?.kind !== "media" && item?.kind !== "web";
  useEffect(() => {
    if (gone) editor.play(null);
  }, [gone, editor]);
  if (item?.kind !== "media" && item?.kind !== "web") return null;
  const name = item.kind === "media" ? item.name || "Video or sound" : item.title || siteOf(item.url);
  return (
    <aside className="media-panel bar" aria-label={name} data-testid="media-panel" onKeyDown={(e) => e.key === "Escape" && editor.play(null)}>
      <header>
        <h2>{name}</h2>
        {item.kind === "web" && <a className="text-button" href={item.url} target="_blank" rel="noopener noreferrer">Open the page</a>}
        <button type="button" className="icon-button" data-testid="media-close" aria-label="Close the player" title="Close the player" autoFocus onClick={() => editor.play(null)}><Icon name="close" /></button>
      </header>
      {item.kind === "web" ? <Embed key={item.url} url={item.url} name={name} /> : <FilePlayer key={item.file} item={item} media={media} />}
    </aside>
  );
}

/** The player of another site, in a frame that reaches nothing of this page. */
function Embed({ url, name }: { url: string; name: string }) {
  const player = playerOf(url);
  if (!player) return <p role="status">This page opens in a window of its own.</p>;
  return (
    <iframe
      className={player.name === "Spotify" ? "media-frame low" : "media-frame"} data-testid="media-frame" title={`${name}, on ${player.name}`} src={player.src} allow="encrypted-media; fullscreen; picture-in-picture"
      // The frame has the origin of its own site, never that of the board. Some of these sites refuse a page without a name.
      sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

function FilePlayer({ item, media }: { item: ElementOf<"media">; media: BoardMedia }) {
  const [share, setShare] = useState(0);
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState("");
  const { file, type, name } = item;
  useEffect(() => {
    const stop = new AbortController();
    let made = "";
    void media.blobOf(file, { onShare: setShare, signal: stop.signal }).then((blob) => {
      if (stop.signal.aborted) return;
      if (!blob) return setProblem("The file didn't arrive. Check the connection, and open it again.");
      made = URL.createObjectURL(blob);
      setAddress(made);
    });
    return () => {
      stop.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [file, media]);
  if (problem) return <p role="alert" data-testid="media-problem">{problem}</p>;
  if (!address) return <p role="status"><progress max={1} value={share} aria-label="Loading" /> Loading {Math.round(share * 100)}%</p>;
  const shared = { src: address, controls: true, autoPlay: true, "aria-label": name, "data-testid": "media-play", onError: () => setProblem("This browser can't play the file.") };
  return type === "sound" ? <audio {...shared} /> : <video {...shared} playsInline />;
}
