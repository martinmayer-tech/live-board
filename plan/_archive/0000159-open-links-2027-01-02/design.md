# Design - 0000159-open-links

## Feature
- Problem: each person needs an account and an invite, so most guests never see a board. A member either changes everything or says nothing.
- Adoption mode: standard-iterative
- Feature ID: 0000159-open-links
- Backlog: none

## Product Layer
- User stories: an owner sends one link to a whole room, a guest joins with a name alone, a reviewer comments and changes nothing else, and a web site shows a board.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Constraints: only the owner opens a link. A closed link ends the visit of each guest at once.
- Integrations: none

## Architecture Layer
- `sync-server` keeps one link per board, with a role, an end date, and a password. It signs a guest token for a visitor.
- The link code is the id of the link and a signature, so the owner copies it again at any time, and the table holds no code.
- A comment-only person has a read-only connection. `sync-server` writes their comments and proves the author.
- The page opens a link before any sign-in. A member who opens it enters as themselves.
- Framing stays off. An operator names the sites that may show the page, at build time.
- Security: the code has 128 random bits and a signature. Passwords rest as scrypt hashes, and tries have a cap. A guest name ends in "(guest)".
- Data privacy: a guest gives a name of their choice. It lives in the token, the presence, and the comments that they write.

## Engineering Layer
- `sync-server`: the link store, the guest tokens, the link and guest routes, the comment routes for people, and the role `commenter`.
- `canvas-web`: the link form, the page of a guest, comments through the server, and the embed mode.

## Component Paths
- src/sync-server/
- src/canvas-web/
- deploy/production/
- docker-compose.yml

## Scope
- In: the above, and the role for members and invites.
- Out: voice for guests, since the voice service admits accounts only. Agent tokens, history, and templates for guests.

## Assumptions
- One link per board is enough. If wrong, the table takes more rows per board later.

## Risks
- A leaked link opens a board to strangers. Likelihood medium, impact medium. A link has an end date by default, and the owner closes it with one click.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 07:01 AM UTC
