import type { ElementOf } from "board-model";

/** What a page learns from a video or a sound before it goes to the server. */
export interface MediaFacts {
  type: ElementOf<"media">["type"];
  seconds: number;
  w: number;
  h: number;
  /** An early picture of the video. */
  cover?: Blob;
}

const MAX_MS = 15_000;
const COVER_SIDE = 1280;
/** The first picture of a video is often black. */
const COVER_AT = 1;

/** Waits for an event of a player. It fails with the player, and after a while. */
const next = (player: HTMLVideoElement, event: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const stop = new AbortController();
    const end = (done: () => void) => () => {
      clearTimeout(timer);
      stop.abort();
      done();
    };
    const fail = end(() => reject(new Error(`no ${event}`)));
    const timer = setTimeout(fail, MAX_MS);
    player.addEventListener(event, end(resolve), { signal: stop.signal });
    player.addEventListener("error", fail, { signal: stop.signal });
  });

async function lengthOf(player: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(player.duration)) return player.duration;
  // A recording of a browser holds no length. A jump past its end makes the player count.
  const moved = next(player, "seeked");
  player.currentTime = 1e9;
  await moved;
  return Number.isFinite(player.duration) ? player.duration : player.currentTime;
}

async function coverOf(player: HTMLVideoElement, seconds: number): Promise<Blob | undefined> {
  const { videoWidth, videoHeight } = player;
  const moved = next(player, "seeked");
  player.currentTime = Math.min(COVER_AT, seconds / 2);
  await moved;
  const scale = Math.min(1, COVER_SIDE / Math.max(videoWidth, videoHeight));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(videoWidth * scale)), height: Math.max(1, Math.round(videoHeight * scale)) });
  canvas.getContext("2d")?.drawImage(player, 0, 0, canvas.width, canvas.height);
  return (await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85))) ?? undefined;
}

/** Reads a video or a sound in the browser. Undefined when this browser can't play it. */
export async function readMedia(file: Blob): Promise<MediaFacts | undefined> {
  const player = document.createElement("video");
  const address = URL.createObjectURL(file);
  try {
    player.muted = true;
    player.playsInline = true;
    player.preload = "auto";
    const ready = next(player, "loadeddata");
    player.src = address;
    await ready;
    const seconds = Math.min(86_400, await lengthOf(player));
    const { videoWidth: w, videoHeight: h } = player;
    if (!w || !h) return { type: "sound", seconds, w: 0, h: 0 };
    const cover = await coverOf(player, seconds).catch(() => undefined);
    return { type: "video", seconds, w, h, ...(cover ? { cover } : {}) };
  } catch {
    return undefined;
  } finally {
    player.removeAttribute("src");
    player.load();
    URL.revokeObjectURL(address);
  }
}
