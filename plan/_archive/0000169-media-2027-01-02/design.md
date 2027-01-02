# Design - 0000169-media

## Feature
- Problem: a board shows pictures, but no video, sound, web page, or PDF. A picture shows all of itself or nothing.
- Adoption mode: standard-iterative
- Feature ID: 0000169-media
- Backlog: none

## Product Layer
- User stories: a researcher drops a PDF report and a recorded interview on the board. A designer pastes links to videos, and crops screenshots to the part that matters.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- Two new kinds of objects: a link and a media file. A picture gets two more fields.
- Files go to the server in parts of 2 MB, in two new tables beside the board. So no request holds a large file in memory.
- The server fetches the previews of links, from public addresses alone. The page then loads nothing from other sites by itself.
- A player in a frame loads after a press, from a short list of sites in the content policy.

## Engineering Layer
- `board-model`: the kinds `link` and `media`, and the crop of a picture.
- `sync-server`: routes for previews and for media files, the tables, and a clean-up of parts that nobody finished.
- `canvas-web`: paste and drop, the player, voice notes, PDF pages with `pdfjs-dist`, and the crop window.
- `agent-mcp`: agents read both kinds.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/
- src/agent-mcp/
- deploy/
- .github/
- package.json
- pnpm-lock.yaml
- docker-compose.yml

## Scope
- In: the above.
- Out: captions, a change of format, Office files, comments at a moment of a video, and live web pages from any site.

## Assumptions
- A media file holds at most 50 MB, and a board 500 MB of them.
- The browser of each person can play the file, since the server changes no format.

## Risks
- A server that fetches addresses can reach its own network. It checks each address after the name lookup, at each redirect, and connects to that address.
- `pdfjs-dist` is large, so the page loads it at the first PDF.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 11:29 AM UTC
