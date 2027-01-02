---
title: "Dependencies - canvas-web"
summary: "Runtime packages, the sync-server connection, and build and test tools."
---
# Dependencies

## Runtime packages

| Package | Version | Use |
|---|---|---|
| `pixi.js` | 8.23.0 | Renders the board on one canvas |
| `@hocuspocus/provider` | 4.10.0 | Syncs the board replica with sync-server |
| `yjs` | 13.6.33 | Holds the board replica document |
| `y-indexeddb` | 9.0.12 | Keeps the offline copy of each board |
| `react`, `react-dom` | 19.3.1 | Renders the page shell and the connection banner |
| `board-model` | workspace | Reads and writes notes, reads presence, and cleans names |
| `proximity-client` | 0.90.0, from `vendor/` | Joins the voice space of a board, and loads LiveKit on a voice join (ADR-0103) |
| `jose` | 6.3.1 | Signs the tokens of the voice suite |
| `lucide-static` | 1.98.0 | The build reads its icons and their words (ADR-0144) |
| `unicode-emoji-json` | 0.9.0 | The build reads the names of emoji (ADR-0144) |
| `emojilib` | 4.0.3 | The build reads more words for emoji (ADR-0144) |
| `uqr` | 0.1.3 | The page draws the QR code of a link with it (ADR-0146) |
| `@codemirror/state`, `@codemirror/view`, `@codemirror/commands` | 6.7.6, 6.44.5, 6.11.2 | The editor of a document, which loads on demand (ADR-0149) |
| `pdfjs-dist` | 6.5.438 | The reader of PDF files, which loads with the first one (ADR-0153). Its licence is Apache-2.0 |
| `oidc-client-ts` | 3.5.0 | Signs people in through Keycloak |

## Services

canvas-web connects to sync-server over WebSocket. The default URL is `ws://{hostname}:1234`. See `interface-contract.md` for the override.

canvas-web joins the voice space of each board at `proximity-server` over WebSocket. Audio flows through LiveKit. `sync-server` gives the page a one-time ticket for each join (ADR-0103).

The token panel calls the sync-server token routes over HTTP on the same host and port (ADR-0061).

canvas-web signs people in at the Keycloak realm `live-board`. Compose runs Keycloak 26.4 on 127.0.0.1:8080.

## Build and test tools

Vite 8.4.2 builds the app. Vitest 5.1.2 runs unit tests. Playwright 1.66.0 runs the end-to-end suite. TypeScript 5.9.3 checks types.
