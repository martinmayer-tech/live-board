# Design - 0000154-mind-maps

## Feature
- Problem: a person who thinks in branches leaves the keyboard for each new box, and places boxes and notes by hand.
- Adoption mode: standard-iterative
- Feature ID: 0000154-mind-maps
- Backlog: none

## Product Layer
- User stories: branch out with a key while writing, lay out a diagram with one press, and sort notes with one press.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Constraints: a board that a person placed by hand stays as it is until they ask for a layout. Each command is one undo step.
- Integrations: none

## Architecture Layer
- The layout of flowcharts in `board-model` takes any boxes and links, and the page reuses it.
- A mind map is boxes and connectors as before, so no new kind of object is needed.
- Security: no change.
- Data privacy: no change.

## Engineering Layer
- `board-model` exports the layout of boxes and links.
- `canvas-web` holds the mind map layout, the sort of notes, the keys, and the buttons.

## Component Paths
- .github/
- src/board-model/
- src/canvas-web/

## Scope
- In: Tab and Alt + Enter while writing, layouts down, across, and as a mind map, and notes by colour, tag, writer, and votes.
- Out: groups that software finds by meaning, and folded branches.

## Assumptions
- People know Tab from other mind map tools. If wrong, the key help and the dots stay.

## Risks
- A layout moves the boxes of others. Likelihood medium, impact low, since undo takes it back.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 11:15 PM UTC
