# Design - 0000168-in-and-out

## Feature
- Problem: people move work between the board and their other tools, and want their own copy of it. Long boards need faster ways to change words and to find actions.
- Adoption mode: standard-iterative
- Feature ID: 0000168-in-and-out
- Backlog: none

## Product Layer
- User stories: an analyst drops a CSV of ideas on the board and gets notes. A facilitator saves a backup of every board before they change jobs.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- The page reads and writes CSV, PDF, and ZIP files itself, with no new dependency.
- One new route gives the contents of a board to its members. Pictures come from the present route.
- A command list reads the same actions that the buttons call.

## Engineering Layer
- `board-model`: a reader and a writer of CSV.
- `sync-server`: the route for the contents of a board.
- `canvas-web`: the dialog for rows, tiles in a PDF, replace, the command list, and the backup on the home page.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/
- src/agent-mcp/

## Scope
- In: the above.
- Out: XLSX files, comments and votes in a backup, scheduled backups, and a backup for operators, who have the database for it.

## Assumptions
- A CSV file stays under 5 MB. A backup stays under 4 GB.

## Risks
- A spreadsheet can run a cell that starts with a sign such as =, so the writer puts a mark before it.
- A backup of many boards meets the request limits, so the page waits and goes on.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 10:59 AM UTC
