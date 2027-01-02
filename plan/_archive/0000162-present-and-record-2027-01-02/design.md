# Design - 0000162-present-and-record

## Feature
- Problem: frames play on one page only, without notes, order, or an audience. Nobody can explain a board to a person who comes later.
- Adoption mode: standard-iterative
- Feature ID: 0000162-present-and-record
- Backlog: none

## Product Layer
- User stories: a presenter shows slides to a room with notes in a second window. A designer records a walk for a team in another time zone. A room joins by phone.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- A frame gets the fields `notes`, `skip`, and `step`. Older pages ignore them.
- The running talk is one field of the session root: the presenter and their slide.
- Walks live in a table of their own in PostgreSQL, apart from the board document, as pictures do (ADR-0120). The track is JSON, and the sound is the file of the browser.
- The page records sound only. The camera stays off in the headers of the page.

## Engineering Layer
- `board-model`: the frame fields, the talk, and the rule for a track.
- `sync-server`: migration 0012, a store, and the routes of walks.
- `canvas-web`: the slide list, the notes window, the talk, the recorder, the walk player, and the QR code.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/
- src/agent-mcp/

## Scope
- In: the above.
- Out: video of a person, and a video file of a walk.

## Assumptions
- A browser records Opus sound in WebM, Ogg, or MP4. Each browser plays at least its own kind and WebM or MP4.

## Risks
- Sound files fill the database. Each walk holds 8 MB at most, and each board 20 walks.

## Dependencies
- Approved dependencies: `uqr` (MIT, no dependencies) for QR codes

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 07:52 AM UTC
