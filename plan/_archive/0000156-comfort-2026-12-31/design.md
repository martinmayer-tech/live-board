# Design - 0000156-comfort

## Feature
- Problem: the page is bright in a dark room, and it needs a browser tab and a network to open.
- Adoption mode: standard-iterative
- Feature ID: 0000156-comfort
- Backlog: none

## Product Layer
- User stories: read the page in a dark room, install the board as an app, and open it without a network.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Constraints: everyone sees the same colours on the board itself, in either theme.
- Integrations: none

## Architecture Layer
- One set of colour tokens holds a light and a dark value each. The page follows the computer until the person chooses.
- A service worker keeps the files of the page, and nothing about a person or a board.
- Security: the worker comes from the page's own origin, which the policy allows already.
- Data privacy: the choice of theme stays in the browser.

## Engineering Layer
- `canvas-web` holds the tokens, the choice, the app manifest, the icons, and the worker.

## Component Paths
- src/canvas-web/

## Scope
- In: a dark theme, an app that installs, a page that opens offline, and an Escape key that keeps the words of a person.
- Out: a dark board surface, and messages from the system while the app is closed.

## Assumptions
- A light board in a dark page is fine, since objects and pictures were made for it. If wrong, a dark board needs a second value for each colour.

## Risks
- An old copy of the page stays after an update. Likelihood low, impact high. The worker asks the network for the page first.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 31 DEC 2026 @ 11:42 PM UTC
