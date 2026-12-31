# Design - 0000144-steady-checks

## Feature
- Problem: two of the server's five last mutation runs stopped at the 180-minute limit and gave no score. Limits and patterns stand in several copies. The secret scan still allows a value that `main` never held.
- Adoption mode: standard-iterative
- Feature ID: 0000144-steady-checks
- Backlog: 0000103, 0000112, 0000113

## Product Layer
- User stories: a maintainer gets a mutation score after each merge, and changes a limit in one place.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Constraints: the same mutants and the same floors.
- Integrations: none

## Architecture Layer
- Security: the scan loses an exception and gains none.
- Data privacy: no change

## Engineering Layer
- `mutation-parts.ts` moves to `.github/scripts/`, and both packages use it.
- The nightly workflow runs six parts and a score job. A newer commit stops the run of an older one.
- `board-model` holds the pattern of a board id. `sync-server`, `agent-mcp`, and `canvas-web` import it with the limits.

## Component Paths
- src/board-model/
- src/sync-server/
- src/agent-mcp/
- src/canvas-web/
- .github/

## Scope
- In: the three backlog entries.
- Out: limits that one component owns alone, such as the size of a request body.

## Assumptions
- Six parts bring each job far below its limit. If wrong, more parts fit with two edits.

## Risks
- A changed import changes a limit. Likelihood low, impact medium. The present tests of each limit stay.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 08:20 PM UTC
