---
title: "ADR 0127: The backlog in four bundles"
summary: "Four pull requests clear the 13 open backlog entries, grouped by the part that they change."
status: "accepted"
component: "-"
version: "0.104.0"
---
# ADR-0127 - The backlog in four bundles

**Feature:** none, a roadmap split
**Decided by:** agent, on a goal that the human set
**Date:** 2026-12-31T20:19:51Z

## Context

The human asked the agent to clear the backlog, which holds 13 entries. Two runs of the server's mutation tests stopped at their limit of 180 minutes on 2026-12-31, and gave no score.

## Decision

- Row 111 comes first, because it mends a check that already fails.
- Row 112 changes how the server carries edits and streams.
- Row 113 changes the members, the tokens, and the offline copy.
- Row 114 changes the page, its host, and the production setup.
- Each row removes its backlog entries when it ships.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| One pull request for each entry | Small changes | 13 runs of CI | Entries of one part share tests |
| One pull request for all | One run | Hard to read, and one fault holds up all | Too large |

## Consequences

**Positive:** each pull request changes one part of the system.

**Negative:** an entry waits for the others in its bundle.

**Risks:** an entry can prove larger than it looks. It then moves to a row of its own.

**Note (2026-12-31):** ADR-0131 replaces rows 113 and 114.
