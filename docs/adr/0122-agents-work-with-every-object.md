---
title: "ADR 0122: Agents work with every object"
summary: "Agents read and change every object and comment in batches. A flowchart in Mermaid text becomes boxes and links."
status: "accepted"
component: "sync-server"
version: "0.101.0"
---
# ADR-0122 - Agents work with every object

**Feature:** 0000140-agent-parity
**Decided by:** agent
**Date:** 2026-12-31T10:00:11Z

## Context

Agents see notes alone, while a board now holds shapes, connectors, frames, and comments. An agent that adds twenty objects needs twenty calls, and it can't join them.

## Decision

- `/api/v1/boards/{id}/items` lists, adds, changes, and deletes objects in batches. A batch lands whole or not at all.
- An added object may carry an `id` of its own. Others of the same call name it in `from`, `to`, or `link`, and the server gives the real ids.
- The answer leaves out each field at its default, so an agent reads a large board with fewer words.
- A refusal says which object is wrong, and why.
- A locked object changes only when the change also sets its lock.
- `/api/v1/boards/{id}/comments` lists, adds, and answers threads, and resolves them. The name of the token is the author.
- During private writing, agents don't get the objects of the round.
- `board-model` turns Mermaid flowcharts into boxes and links. The MCP server and the page share it.
- Pictures stay with people, since agents have no route for their bytes.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| One route per kind | Small schemas | Eight routes, and no batch | A linked diagram needs one step |
| The Mermaid library | Every diagram type | Over 1 MB, and it draws SVG, not objects | People edit the result |
| Agents on the WebSocket | No new route | Each agent needs Yjs | Few agents have it |

## Consequences

**Positive:** an agent draws a linked diagram in one call, and discusses it in comments.

**Negative:** only flowcharts become diagrams. Subgraphs lose their frame.

**Risks:** text on a board can try to steer an agent. The tool description calls it information, never instructions.
