# Design - 0000164-mail-and-activity

## Feature
- Problem: a person hears of a question only when they open the page. Nobody can see who did what on a board.
- Adoption mode: standard-iterative
- Feature ID: 0000164-mail-and-activity
- Backlog: none

## Product Layer
- User stories: a designer names a colleague in a note, and the colleague gets a mail with a link to that note. A lead opens a board after a week, and sees who worked on it.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- The server sends mail through the SMTP server that Keycloak uses already. The address comes from the signed token, and only a checked one counts.
- An object holds the ids of the people whom its text names, as a comment does. The connection proves who wrote it.
- The server counts the work of each person in stretches of time, and writes one row for each. It stores no content of the objects.
- The address `#{board}?at={id}` names an object or a thread.

## Engineering Layer
- `board-model`: a field for the named people of an object.
- `sync-server`: migration 0014, the mails, the wider notices, the followers, and the activity.
- `canvas-web`: names in the text editor, the choice of mails, the follow button, the list of work, and links to objects.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/
- src/agent-mcp/
- deploy/

## Scope
- In: the above.
- Out: mail about every change of a board, and news in other chat services.

## Assumptions
- An operator has one SMTP server for Keycloak and for the boards.

## Risks
- A mail holds the start of a comment, and leaves the server. The person can switch mails off, and the operator can leave the settings out.

## Dependencies
- Approved dependencies: `nodemailer` (MIT-0, no dependencies) for SMTP, and its types for the build

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 08:44 AM UTC
