# Design - 0000166-planning

## Feature
- Problem: a task shows a status, a person, and a day. A team can't see all tasks of a board in one place, or what comes first.
- Adoption mode: standard-iterative
- Feature ID: 0000166-planning
- Backlog: none

## Product Layer
- User stories: a team lead sees who has too much to do. A project lead moves the bars after a delay, and sees which tasks clash.
- Acceptance criteria confirmed: 3 requirements in `requirements/`.
- Integrations: none

## Architecture Layer
- A task gets four more fields. The steps are live text, so two people tick at once.
- A connector between two tasks already says what comes first, so the order needs no new data.
- The plan view reads the tasks of the board and writes to them. It stores nothing of its own.

## Engineering Layer
- `board-model`: the fields, the steps, and the order of tasks.
- `canvas-web`: the foot of a task, its panel, and the plan window with lanes, a table, and a timeline.
- `agent-mcp`: words about the new fields.

## Component Paths
- src/board-model/
- src/canvas-web/
- src/sync-server/
- src/agent-mcp/

## Scope
- In: the above.
- Out: plans over several boards, tasks that repeat, an order by hand inside a lane, and exchange with Jira or other trackers.

## Assumptions
- A plan stays under 1,000 tasks.

## Risks
- A view with many tasks could draw slowly, so a check runs with 500 tasks.

## Dependencies
- Approved dependencies: none new

## Active Skills
None

## Skill Map
None

## Repo Instructions
None

## Confirmation
Agent confirmed against plan/north-star.md: yes // Date and Time confirmed: 02 JAN 2027 @ 09:48 AM UTC
