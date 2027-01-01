# Design - 0000152-tables-and-cards

## Feature
- Problem: a table on the board is a pile of notes, and a task is a note without a person, a date, or a status.
- Adoption mode: standard-iterative
- Feature ID: 0000152-tables-and-cards
- Backlog: none

## Product Layer
- User stories: write in the cells of a table, paste one from a spreadsheet, and follow tasks on a kanban board.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Constraints: two people write in two cells at once, and both keep their words.
- Integrations: none

## Architecture Layer
- A table and a card are two new kinds in the schema of ADR-0112, so they sync, store, and undo like the rest.
- The cells of a table are one live text with a tab between cells and a new line between rows.
- Security: no new route and no new input from outside the board.
- Data privacy: a card stores a display name that a person typed. Anyone who can edit takes it off.

## Engineering Layer
- `board-model` holds both kinds and the changes of rows, columns, and cells.
- `canvas-web` lays out a table and a card once, for the board and for SVG files.
- `sync-server` and `agent-mcp` describe the new kinds.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/
- src/agent-mcp/

## Scope
- In: rows, columns, a head row, column widths, cards with a person, a day, and a status, and a kanban template.
- Out: formulas, joined cells, sorting, and messages about late tasks.

## Assumptions
- A board needs small tables. If wrong, a spreadsheet stays the better tool.

## Risks
- An older page doesn't know the new kinds, and leaves them out until it reloads. Likelihood medium, impact low.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 10:36 PM UTC
