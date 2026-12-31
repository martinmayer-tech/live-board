# Design - 0000149-version-history

## Feature
- Problem: one person can delete the work of everyone, and only that person can undo it. Nobody can see how a board looked before.
- Adoption mode: standard-iterative
- Feature ID: 0000149-version-history
- Backlog: none

## Product Layer
- User stories: look at an older version, name one, bring one back, and copy one to a new board.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Constraints: versions come by themselves. A person can take back a restore with undo.
- Integrations: none

## Architecture Layer
- Security: only members read versions, and viewers write none. The routes follow the picture routes for tokens, origins, and caps.
- Data privacy: a version holds what the board held. A deleted board loses its versions after 30 days, with its contents.

## Engineering Layer
- `sync-server` adds the table `board_versions`. A store copies the row that it replaces, once in 5 minutes of work.
- A board keeps the 6 newest automatic versions, the last of each of 12 hours, the last of each of 14 days, and 30 named ones.
- `board-model` adds a function that makes the objects of one board equal to those of another.
- `canvas-web` adds a window that lists the versions and draws the chosen one.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/

## Scope
- In: the objects of the board.
- Out: a restore leaves the board name, comments, votes, and the timer as they are. A list of who changed what stays out.

## Assumptions
- 5 minutes is close enough. If wrong, one constant changes it.

## Risks
- Versions fill the disk. Likelihood medium, impact medium. Each board has a fixed number of them.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 09:35 PM UTC
