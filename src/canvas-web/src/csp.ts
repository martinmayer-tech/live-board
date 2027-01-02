import { apiBaseFrom } from "./agent-tokens.ts";
import { PLAYER_ORIGINS, playersOn } from "./known-players.ts";

/** Build-time settings the policy depends on (ADR-0017). */
export interface PolicyInput {
  /** `VITE_SYNC_URL`. Without it, the page connects to port 1234 on its own host. */
  syncUrl?: string;
  /** `VITE_OIDC_AUTHORITY`. Without it, the page has no sign-in. */
  oidcAuthority?: string;
  /** `VITE_PROXIMITY_URL`. Without it, the page has no voice (ADR-0103). */
  proximityUrl?: string;
  /** `VITE_LIVEKIT_URL`. The page learns this address at run time, but the policy needs it at build time. */
  livekitUrl?: string;
}

/** `VITE_PLAYERS`. With `off`, the page shows no player of another site (ADR-0153). */
export type PlayerSetting = string | undefined;

/** The sync fallback in `sync.ts` is `ws://{host}:1234`, so any host on that port. The token panel calls it over HTTP (ADR-0061). */
const SYNC_FALLBACK = ["ws://*:1234", "wss://*:1234", "http://*:1234", "https://*:1234"];

/** The WebSocket origin of an address that may use either scheme. */
function socketOrigin(address: string): string {
  const url = new URL(address);
  url.protocol = url.protocol.replace("http", "ws");
  return url.origin;
}

/** Refuses a build whose page would send boards or sign-ins without TLS to another computer (ADR-0134). */
export function requireTls(input: PolicyInput): void {
  for (const [name, address] of Object.entries(input) as [string, string | undefined][]) {
    if (!address) continue;
    const { protocol, hostname } = new URL(address);
    const local = /^(127\.\d+\.\d+\.\d+|\[::1\]|(.+\.)?localhost)$/.test(hostname);
    if (!local && !["https:", "wss:"].includes(protocol)) throw new Error(`${name} needs https: or wss: for ${hostname}`);
  }
}

/**
 * Returns the Content-Security-Policy for the built page.
 * Scripts and styles come from the page's own origin only, and no source may use eval.
 */
export function contentSecurityPolicy({ syncUrl, oidcAuthority, proximityUrl, livekitUrl }: PolicyInput, players?: PlayerSetting): string {
  const sync = syncUrl ? [new URL(syncUrl).origin, apiBaseFrom(syncUrl)] : SYNC_FALLBACK;
  const signIn = oidcAuthority ? [new URL(oidcAuthority).origin] : [];
  // LiveKit's client also asks over HTTP why a connection failed.
  const voice = [...(proximityUrl ? [socketOrigin(proximityUrl)] : []), ...(livekitUrl ? [socketOrigin(livekitUrl), apiBaseFrom(socketOrigin(livekitUrl))] : [])];
  const frames = [...(signIn.length ? ["'self'", ...signIn] : []), ...(playersOn(players) ? PLAYER_ORIGINS : [])];
  const policy: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'"]],
    ["style-src", ["'self'"]],
    // The player shows pictures that the page fetched itself (ADR-0120).
    ["img-src", ["'self'", "blob:"]],
    // A video or a sound plays from bytes that the page fetched itself (ADR-0153).
    ["media-src", ["'self'", "blob:"]],
    ["worker-src", ["'self'"]],
    ["connect-src", ["'self'", ...sync, ...signIn, ...voice]],
    // Silent renewal ends its iframe on the page's own origin (ADR-0050).
    ["frame-src", frames.length ? frames : ["'none'"]],
    ["form-action", ["'self'", ...signIn]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
  ];
  return policy.map(([name, sources]) => `${name} ${sources.join(" ")}`).join("; ");
}
