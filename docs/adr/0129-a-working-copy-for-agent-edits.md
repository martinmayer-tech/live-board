---
title: "ADR 0129: A working copy for agent edits"
summary: "Each board that agents edit keeps one copy that follows it, and the store after an edit waits as it does for people."
status: "accepted"
component: "sync-server"
version: "0.106.0"
---
# ADR-0129 - A working copy for agent edits

**Feature:** 0000145-lighter-server
**Decided by:** agent
**Date:** 2026-12-31T20:54:59Z

## Context

Each agent edit copied the whole board, so the size cap could refuse the edit before it landed (ADR-0016). It also stored the board at once. On a board of 1.2 MB, one edit took 12.77 ms of server time in a test on 2026-12-31, without the store. All people on the server wait during that time.

## Decision

- Each board that agents edit keeps one working copy. The copy takes every update of the live board.
- An edit runs on the copy, inside the transaction of the live board. The size cap checks the update of the edit alone.
- A refusal or an error drops the copy, because it may hold a part that the board never gets.
- The copy goes 30 seconds after the last agent edit, or with its board.
- The first edit costs its owner the whole board in the budget of ADR-0096. Each later one costs its own bytes.
- The store after an agent edit waits two seconds, and at most ten, as after an edit of a person. Several edits then share one store.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Edit the live board, and undo a refused edit | No copy at all | People see the edit and its undo, and the history grows | A refused edit must leave no trace |
| Store before each reply | A 200 reply survives a crash | One store of the whole board per edit fills the database pool | People accept the same wait for their own edits |
| A flag that waits for the store | Callers choose | A new part of the API that nobody asked for | A later feature can add it |

## Consequences

**Positive:** the same edit takes 0.27 ms once the copy exists.

**Negative:** a crash can lose the agent edits of the last ten seconds. A normal stop stores them first.

**Risks:** a board that agents edit takes about twice the memory while its copy lives.
