interface ImportMetaEnv {
  readonly VITE_SYNC_URL?: string;
  readonly VITE_OIDC_AUTHORITY?: string;
  readonly VITE_OIDC_CLIENT_ID?: string;
  /** Address of the voice service. Without it, the page has no voice (ADR-0103). */
  readonly VITE_PROXIMITY_URL?: string;
  /** The sites that may show a board inside their pages, for the code that an owner pastes (ADR-0143). */
  readonly VITE_EMBED_ORIGINS?: string;
  /** With `off`, no video or sound of another site plays beside the board (ADR-0153). */
  readonly VITE_PLAYERS?: string;
  /** Address of the media server, for the page's policy. The service names it to the page at run time. */
  readonly VITE_LIVEKIT_URL?: string;
}
