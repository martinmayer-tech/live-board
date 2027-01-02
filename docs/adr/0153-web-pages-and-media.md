---
title: "ADR 0153: Web pages, videos, sounds, and PDF pages on a board"
summary: "The server reads public pages for cards, and keeps videos and sounds in parts. Players of other sites load after a press. The page reads PDF files itself."
status: "accepted"
component: "board-model, sync-server, canvas-web, agent-mcp"
version: "0.127.0"
---
# ADR-0153 - Web pages, videos, sounds, and PDF pages on a board

**Feature:** 0000169-media
**Decided by:** agent
**Date:** 2027-01-02T11:54:12Z

## Context

People paste links, drop recordings, and bring PDF files to a board. FigJam and Miro show all of these on the canvas.

## Decision

- A lone address that a person pastes becomes a card. The server reads the page, since a browser may not.
- The server connects to public addresses only, on ports 80 and 443. It checks the address of the connection itself, after each redirect. `LINK_PREVIEWS=off` stops it.
- YouTube, Vimeo, Loom, and Spotify play beside the board, in a closed frame. The frame loads after a press, and learns the address of the server alone. `VITE_PLAYERS=off` removes them.
- Videos and sounds travel in parts of 2 MiB, so neither side holds a whole request of 50 MiB. PostgreSQL keeps them, as it keeps pictures.
- The first bytes decide the type. A board holds 500 MiB.
- `pdfjs-dist` draws the pages in the browser, and each page becomes a picture. Its older build runs in every browser that the page supports.
- A crop is a field of the picture, so the whole picture comes back at any time.
- A board file holds at most 100 MB of media.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Every site in a frame | Any page on the board | Most sites refuse it, and each one sees the people | Cards work for every page |
| A store for objects, such as S3 | Cheap space | One more service to run | One database keeps one backup |
| PDF pages drawn on the server | No reader in the page | Untrusted files on the server | The browser is a closed place |
| A new picture for each crop | Small files | The rest is gone | People change their minds |

## Consequences

**Positive:** recordings, links, and reports stand beside the ideas about them.

**Negative:** a PDF file needs the network the first time in each release. The chunk of the reader has 499 778 bytes, close to the limit of 500 000.

**Risks:** a browser may not play what another one recorded. The player then says so.
