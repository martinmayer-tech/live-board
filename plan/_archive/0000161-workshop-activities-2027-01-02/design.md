# Design - 0000161-workshop-activities

## Feature
- Problem: a group can time, vote, and write in private, but it can't ask a question, estimate, draw lots, split up, or work without names.
- Adoption mode: standard-iterative
- Feature ID: 0000161-workshop-activities
- Backlog: none

## Product Layer
- User stories: a facilitator asks a poll, estimates stories, picks who speaks, and splits a room into groups. A team works to quiet music.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- The state of each activity joins the Yjs root `session`, and the answers of a poll get the root `answers`. Both changes only add.
- Every page computes the same result from the same data, as for votes (ADR-0117).
- The page makes the music with Web Audio. So no file, licence, or other site comes along.
- A reaction takes any single emoji. The server and the pages share that rule.

## Engineering Layer
- `board-model`: a module `activities.ts` with the readers and writers, and the copy into a rebuilt board.
- `canvas-web`: the session panel in parts, the poll card, the turn and group pills, the music, and the high five.
- `sync-server`: no change beyond the shared presence rule.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/

## Scope
- In: the above.
- Out: a poll that people answer from a phone without the board, which belongs to the presentation bundle.

## Assumptions
- Groups trust each other, as for votes. Hidden names keep the page quiet, and don't hide anyone from a person who reads the data.

## Risks
- A browser plays no sound before the first press. The music then starts with that press.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 07:38 AM UTC
