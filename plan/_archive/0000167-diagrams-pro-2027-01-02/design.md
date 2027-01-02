# Design - 0000167-diagrams-pro

## Feature
- Problem: large diagrams need control over lines, lanes, and layers. Teams also bring diagrams from other tools.
- Adoption mode: standard-iterative
- Feature ID: 0000167-diagrams-pro
- Backlog: none

## Product Layer
- User stories: an architect drops a draw.io file on the board and the team goes on with it. An analyst hides the layer with the old process.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- A connector holds its bends as points on the board, and one function still makes its line for all drawings.
- Each object names its layer, and the board holds the list of layers. The page hides and locks through the same mask as private writing.
- A reader for each language makes one common graph, which the present layout places.
- The page reads files itself. A file never goes to a server, and the reader knows no outside entities.

## Engineering Layer
- `board-model`: bends, lanes, layers, and the readers of Mermaid and PlantUML.
- `canvas-web`: handles for bends, jumps, the panel of layers, and the readers of draw.io and Visio files.
- `agent-mcp`: words about the new fields and languages.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/
- src/agent-mcp/

## Scope
- In: the above.
- Out: export to draw.io or Visio, styles in Mermaid and PlantUML text, pictures inside imported files, and the old binary Visio format.

## Assumptions
- A file stays under 20 MB, and a page under 5,000 objects.

## Risks
- No sample from a real company tests the readers. Samples from open packages do.
- A packed file could unfold to a great size, so the reader stops at a limit.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 10:17 AM UTC
