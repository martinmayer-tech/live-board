# Design - 0000150-ready-to-host

## Feature
- Problem: the stack in the repository serves one computer. A team that wants it on a server has to work out TLS, passwords, and backups alone.
- Adoption mode: standard-iterative
- Feature ID: 0000150-ready-to-host
- Backlog: 0000104, 0000105, 0000107, 0000109

## Product Layer
- User stories: put Live Board on a server, back it up, hand a board to another member, and work on a shared computer without a trace.
- Acceptance criteria confirmed: 4 requirements in `requirements/`.
- Constraints: the local stack keeps its commands and addresses.
- Integrations: Caddy with Let's Encrypt

## Architecture Layer
- Security: TLS on each public host, a password for each database account, no public admin console, and closed sign-up by default.
- Data privacy: a shared computer keeps no board copy, and backups hold every board.

## Engineering Layer
- `deploy/production/` holds a Compose file over the local one, a Caddyfile, and scripts for setup, backup, and restore.
- The realm file takes its addresses from the environment, with the local ones as defaults.
- `sync-server` hands a board on in one transaction. `canvas-web` adds the button, the shared computer choice, and safer headers.

## Component Paths
- src/canvas-web/
- src/sync-server/
- deploy/
- .github/
- docker-compose.yml

## Scope
- In scope: one server with Docker, five host names, and one database.
- Out of scope: several servers, a relay for strict networks, and scheduled backups to another place.

Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 09:54 PM UTC
