# Design - 0000158-one-address

## Feature
- Problem: the stack of a server takes ports 80 and 443 on every address. A GitHub runner sometimes has its own proxy on `127.0.0.2:443`, and then CI fails.
- Adoption mode: standard-iterative
- Feature ID: 0000158-one-address
- Backlog: none

## Product Layer
- User stories: an owner whose server has another program on one address picks the address for Live Board.
- Acceptance criteria confirmed: 1 requirement in `requirements/`.
- Constraints: a server without the setting keeps every address.
- Integrations: none

## Architecture Layer
- `LISTEN_ADDRESS` in `deploy/production/.env` is optional. Compose puts it before the three ports of the proxy.
- Security: the setting can only make the stack less public.
- Data privacy: no new data.

## Engineering Layer
- CI sets `127.0.0.1`. The script that waited for the port goes, since the port stayed busy for two minutes.

## Component Paths
- deploy/
- .github/
- src/sync-server/

## Scope
- In: the address of the proxy.
- Out: the address of the two audio ports.

## Assumptions
- The proxy of a runner stays on `127.0.0.2`. If wrong, CI fails with the same message, and a free port is the next step.

## Risks
- None known.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 01 JAN 2027 @ 06:06 AM UTC
