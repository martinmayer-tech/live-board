/** The sites whose own player the board can show, and the origin that each player loads from (ADR-0153). */
const PLAYERS: readonly { name: string; origin: string; path: (url: URL) => string | undefined }[] = [
  {
    name: "YouTube", origin: "https://www.youtube-nocookie.com",
    path: ({ hostname, pathname, searchParams }) => {
      const site = hostname.replace(/^(?:www|m|music)\./, "");
      const id = site === "youtu.be" ? pathname.slice(1) : site === "youtube.com" ? (searchParams.get("v") ?? /^\/(?:shorts|live|embed)\/([^/]+)/.exec(pathname)?.[1]) : undefined;
      if (!id || !/^[\w-]{11}$/.test(id)) return undefined;
      const start = /^(\d{1,6})s?$/.exec(searchParams.get("t") ?? searchParams.get("start") ?? "")?.[1];
      return `/embed/${id}${start ? `?start=${start}` : ""}`;
    },
  },
  {
    name: "Vimeo", origin: "https://player.vimeo.com",
    path: ({ hostname, pathname }) => {
      const [, id, key] = /^\/(?:video\/)?(\d{6,12})(?:\/([0-9a-f]{6,20}))?\/?$/.exec(pathname) ?? [];
      return /^(?:www\.|player\.)?vimeo\.com$/.test(hostname) && id ? `/video/${id}?dnt=1${key ? `&h=${key}` : ""}` : undefined;
    },
  },
  {
    name: "Loom", origin: "https://www.loom.com",
    path: ({ hostname, pathname }) => {
      const id = /^\/(?:share|embed)\/([0-9a-f]{32})\/?$/.exec(pathname)?.[1];
      return /^(?:www\.)?loom\.com$/.test(hostname) && id ? `/embed/${id}` : undefined;
    },
  },
  {
    name: "Spotify", origin: "https://open.spotify.com",
    path: ({ hostname, pathname }) => {
      const [, kind, id] = /^\/(?:intl-[a-z]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{22})\/?$/.exec(pathname) ?? [];
      return hostname === "open.spotify.com" && id ? `/embed/${kind}/${id}` : undefined;
    },
  },
];

export const PLAYER_ORIGINS: readonly string[] = PLAYERS.map(({ origin }) => origin);

/** False in a page whose operator built it without the players of other sites. */
export const playersOn = (setting: unknown): boolean => setting !== "off";

/** The player for a web address. Undefined for any other page, which opens in a window of its own. */
export function playerOf(address: string, on = playersOn(import.meta.env.VITE_PLAYERS)): { name: string; src: string } | undefined {
  if (!on || !URL.canParse(address)) return undefined;
  const url = new URL(address);
  for (const { name, origin, path } of PLAYERS) {
    const found = path(url);
    if (found) return { name, src: origin + found };
  }
  return undefined;
}
