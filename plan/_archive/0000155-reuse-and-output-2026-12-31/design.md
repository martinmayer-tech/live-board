# Design - 0000155-reuse-and-output

## Feature
- Problem: good work stays on one board. A person can't keep a set-up, hand out slides, move pictures, or grow a board past 4 MiB.
- Adoption mode: standard-iterative
- Feature ID: 0000155-reuse-and-output
- Backlog: none

## Product Layer
- User stories: keep a template of one's own, save frames as a PDF, paste pictures on another board, and work on a very large board.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Constraints: nobody else sees the templates of a person, and a paste reads only boards that the person may open.
- Integrations: none

## Architecture Layer
- `sync-server` owns the templates of each person in a new table, behind three routes.
- The page writes the PDF itself, one picture per page, so no new dependency is needed.
- A paste reads the pictures from the other board and adds them to this one, with the rights of the person.
- Security: caps on the count and the size of templates, and on requests per person.
- Data privacy: a person deletes their templates at any time.

## Engineering Layer
- `sync-server` holds the table, the routes, and the higher cap of a board.
- `board-model` allows more objects in one board file.
- `canvas-web` holds the gallery entries, the PDF writer, and the paste.
- `agent-mcp` reads the larger answers of a larger board.

## Component Paths
- src/board-model/
- src/sync-server/
- src/canvas-web/
- src/agent-mcp/

## Scope
- In: own templates, a PDF of frames, pictures between boards, and boards of 8 MiB.
- Out: templates for a group, and text that a reader can select in the PDF.

## Assumptions
- A group shares a template as a board file or as a board. If wrong, shared templates are the next step.

## Risks
- A board of 8 MiB loads slowly on an old computer. Likelihood medium, impact low.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 11:27 PM UTC
