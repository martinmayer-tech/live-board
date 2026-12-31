# Design - 0000148-see-and-find

## Feature
- Problem: on a large board, a person can't find words, can't see where they are, and can't see what others have in hand. They can't answer each other without voice or a comment.
- Adoption mode: standard-iterative
- Feature ID: 0000148-see-and-find
- Backlog: 0000101

## Product Layer
- User stories: find any words, see the whole board on a small map, see what others have selected, react, and say a few words beside the pointer.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Constraints: each part works from the keyboard and for a viewer. Nothing here changes the board.
- Integrations: none

## Architecture Layer
- Security: the server stamps the new presence fields as it does the cursor. Words reach the page as text only, without hidden characters, and with a length limit.
- Data privacy: words and reactions live in memory for some seconds. The server stores none.

## Engineering Layer
- `board-model` adds the area of the selection, words, and a reaction to presence.
- `canvas-web` adds a search bar, a small map, a bar to speak and react, and frames around the selection of others.
- Only the cursors that an event names redraw, at most once per frame.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/

## Scope
- In: search in objects, the map, selections, reactions, words, and entry 0000101.
- Out: search in comments, which have a list of their own.

## Assumptions
- A frame around the whole selection is enough. If wrong, presence needs the id of each object.

## Risks
- An older page drops the new fields. Likelihood low, impact low. It then shows the cursor alone.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 09:24 PM UTC
