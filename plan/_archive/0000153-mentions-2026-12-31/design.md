# Design - 0000153-mentions

## Feature
- Problem: a comment reaches only people who open the board and look for it.
- Adoption mode: standard-iterative
- Feature ID: 0000153-mentions
- Backlog: none

## Product Layer
- User stories: name a member in a comment, see on the home page what is new, and go straight to that comment.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Constraints: nobody learns about a board that they can't open, and nobody speaks in the name of someone else.
- Integrations: none

## Architecture Layer
- A message holds the people that it names. The server watches comments and writes one notice per person and message.
- `sync-server` owns the notices in a new table. Two routes read and clear those of the caller.
- Security: the sender comes from the token of the connection, and never from the message.
- Data privacy: a notice goes once the person reads it, when the message goes, or after 30 days.

## Engineering Layer
- `board-model` reads and writes the people that a message names.
- `sync-server` holds the table, the watch, and the routes.
- `canvas-web` offers names after an @, and shows what is new on the home page and on the pins.

## Component Paths
- src/board-model/
- src/sync-server/
- src/canvas-web/

## Scope
- In: mentions of members, answers in a thread that a person wrote in, a list on the home page, and marks on the board.
- Out: mail, push messages, and mentions from agents.

## Assumptions
- People open the home page or a board during a day. If wrong, mail is the next step.

## Risks
- A comment that arrives while the database is down gives no notice. Likelihood low, impact low.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 10:57 PM UTC
