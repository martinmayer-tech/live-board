---
title: "ADR 0131: What people need first"
summary: "The new features and the last backlog entries share one order, set by how often and how badly a gap hurts a person on a board."
status: "accepted"
component: "-"
version: "0.106.0"
---
# ADR-0131 - What people need first

**Feature:** none, a roadmap order
**Decided by:** agent, at the request of the human
**Date:** 2026-12-31T20:57:08Z

## Context

Seven backlog entries and nine groups of features remain. The human asked the agent to set the order by what matters most to users. The project has no user research yet, so this order is a judgement.

## Decision

The order asks how many people meet a gap, how often, and what it costs them.

1. **See and find:** search, a small map, the selections of others, and reactions. People need these on each visit. The circles of who is here exist already. Entry 0000101 joins this row.
2. **Version history:** one person can delete the work of all, and nobody else can undo it.
3. **Ready to host:** a safe production setup, a new owner for a board, and shared computers (0000104, 0000105, 0000107, 0000109).
4. **Rich notes**, then **tables and cards**: what people write most.
5. **Mentions**, then **mind maps and tidy diagrams**, **reuse and output**, and **comfort**.
6. **Upkeep** that nobody sees comes last (0000102, 0000106).

Rows 113 and 114 of ADR-0127 go, and their entries move as above.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Backlog first | Fewer open entries | People see little of it | Only four entries touch a person |
| All features first | Quick wins | A real server waits for its safe setup | Hosting comes before most people can use the board |

## Consequences

**Positive:** each of the next three rows closes a gap that blocks daily use.

**Negative:** two upkeep entries wait for nine other rows.

**Risks:** real use can prove this order wrong. The agent then changes it here.
