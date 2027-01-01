# Design - 0000157-quiet-upkeep

## Feature
- Problem: the record of each old agent token stays for ever, and unit tests miss parts of the page.
- Adoption mode: standard-iterative
- Feature ID: 0000157-quiet-upkeep
- Backlog: 0000102-page-test-gaps, 0000106-token-table-growth

## Product Layer
- User stories: a person sees the tokens that matter, and a change to the page can't break a panel unseen.
- Acceptance criteria confirmed: 2 requirements in `requirements/`.
- Constraints: a record stays while its token could still pass the check of its signature and date.
- Integrations: none

## Architecture Layer
- `sync-server` deletes the record of a token 30 days after the token's last day. The daily clean-up of deleted boards does it.
- The list gives at most 200 records, and live ones come first.
- Security: a missing record refuses its token, as a revoked one does.
- Data privacy: names of old tokens go too.

## Engineering Layer
- `sync-server` holds the clean-up and the capped list. The table keeps its columns.
- `canvas-web` gets tests for the signed-in page, its panels, and the dots of a vote.

## Component Paths
- src/sync-server/
- src/canvas-web/

## Scope
- In: old token records, the length of the list, and page tests.
- Out: a setting for the 30 days, and pages in the list.

## Assumptions
- Nobody needs the record of a token 30 days after its last day. If wrong, the constant grows.

## Risks
- A clean-up deletes a live record. Likelihood low, impact high. Tests cover the border.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 01 JAN 2027 @ 12:00 AM UTC
