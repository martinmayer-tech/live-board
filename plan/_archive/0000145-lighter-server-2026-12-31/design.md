# Design - 0000145-lighter-server

## Feature
- Problem: each agent edit copies and stores the whole board. Each event stream builds the same message for itself. A person can resend a full board without end, and each copy costs a measure.
- Adoption mode: standard-iterative
- Feature ID: 0000145-lighter-server
- Backlog: 0000099, 0000100, 0000111

## Product Layer
- User stories: agents edit large boards at speed, and people on the same server notice nothing.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Constraints: a refused edit leaves no trace on the board. The API keeps its answers.
- Integrations: none

## Architecture Layer
- Security: caps on streams per owner and on repeated bytes per person.
- Data privacy: no change

## Engineering Layer
- One working copy per board follows the live document. Agent edits run on it, inside the transaction of the live board.
- A store after an agent edit waits like the store after a person's edit.
- One feed per board builds the stream message once per window.
- An update that adds nothing skips the size check, and counts towards a budget per person.

## Component Paths
- src/sync-server/

## Scope
- In: the three backlog entries.
- Out: events that carry changes only, because agents rely on the full list.

## Assumptions
- A crash may lose some seconds of agent edits, as it may for people. If wrong, a caller needs a flag that waits for the store.

## Risks
- The working copy drifts from the board. Likelihood low, impact high. A refusal or an error drops the copy, and a test compares both.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 08:50 PM UTC
