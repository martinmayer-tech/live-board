# Design - 0000163-boards-in-order

## Feature
- Problem: a person with many boards finds them by title alone. A group shares each board one by one, and a deleted board is gone.
- Adoption mode: standard-iterative
- Feature ID: 0000163-boards-in-order
- Backlog: none

## Product Layer
- User stories: a team lead puts ten boards in one space, and a new colleague gets all of them with one invite. A person finds the board on which somebody wrote a word. An owner brings back a board that they deleted by mistake.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- A space has people and boards. The role of a person on a board is the higher one of their own role and their role in its space. Nobody owns a board through a space.
- The server writes a sketch and the words of each board when it stores the board. The home page draws the sketch as SVG, so no page sends a picture.
- The search reads the words of the boards that the person can open.
- A deletion keeps the list of people with the record, so the bin can give the roles back.

## Engineering Layer
- `sync-server`: migration 0013, a store and routes for spaces, and routes for stars, the bin, and the search.
- `board-model`: the sketch and the words of a board.
- `canvas-web`: the home page with spaces, stars, sorting, pictures, the bin, and the search.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/

## Scope
- In: the above.
- Out: groups inside a space, and boards in more than one space.

## Assumptions
- A person has a few hundred boards at most, so a search reads their words without an index.

## Risks
- A space opens boards to many people. Only the owner of a board puts it there, and the page names everyone who gets in.

## Dependencies
- Approved dependencies: none

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 08:12 AM UTC
