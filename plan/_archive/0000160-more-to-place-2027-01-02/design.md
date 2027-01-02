# Design - 0000160-more-to-place

## Feature
- Problem: the board has 12 shapes, 16 stamps, and 8 note colours. Diagrams of processes, software, and networks need more, and code has no place.
- Adoption mode: standard-iterative
- Feature ID: 0000160-more-to-place
- Backlog: none

## Product Layer
- User stories: an analyst draws a process in BPMN, a developer shares code, and a facilitator turns a list into notes.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- Shapes stay one list in `board-model`, and each is an outline with lines inside. `canvas-web` puts them in groups.
- Two new kinds: `code` with live text and a language, and `icon`, which holds its own path data. So a board needs no icon list to draw.
- A stamp takes any single emoji of the Unicode set.
- No stored field changes its meaning. Older pages leave out kinds that they don't know.

## Engineering Layer
- `board-model`: the shapes, the two kinds, and the rules for paths and emoji.
- `canvas-web`: the drawing, the pickers, the colour of code, and the grid choice.
- `agent-mcp`: the words that describe the new kinds.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/agent-mcp/
- src/sync-server/

## Scope
- In: the above.
- Out: cards for web links, which move to the media bundle with other embeds. Class boxes with parts, which come with the professional diagrams.

## Assumptions
- The icons of Lucide suit most boards. If wrong, a picture file works as before.

## Risks
- Path data from a stranger reaches the drawing code. Likelihood medium, impact low. A rule accepts only whole commands with numbers in range.

## Dependencies
- Approved dependencies: `lucide` (ISC) and `unicode-emoji-json` (MIT), in chunks that load on demand

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 07:22 AM UTC
