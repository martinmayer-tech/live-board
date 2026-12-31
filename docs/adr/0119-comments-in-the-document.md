---
title: "ADR 0119: Comments in the document"
summary: "A thread is one shared map with a list of messages. It counts its place from the object under it."
status: "accepted"
component: "board-model"
version: "0.98.0"
---
# ADR-0119 - Comments in the document

**Feature:** 0000137-comments
**Decided by:** agent
**Date:** 2026-12-31T08:56:35Z

## Context

People review a board at different times. They need to ask about one place and get an answer there. A note for each question clutters the work, and nobody knows which ones still need an answer.

## Decision

- A `comments` map in the board document holds one thread for each id. A thread has a place, a list of messages, and a mark once someone resolves it.
- A thread on an object counts its place from the corner of that object, so it moves along.
- Before an object goes, its threads rest where they are.
- A message holds the id, the name, the text, and the time from its writer.
- An answer opens a resolved thread again.
- Undo leaves comments alone, since they belong to a conversation.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A table in PostgreSQL | The server vouches for each author | A second way to sync, and none offline | The document already syncs, stores, and resets |
| Comments as one more kind of element | Less code | Frames and copies would take them along | A comment is about the work, not part of it |

## Consequences

**Positive:** comments work offline, and two answers at once both stay.

**Negative:** the server doesn't check who wrote a message. A member with the tools of a developer can write under another name. A history reset drops a comment that never reached the server.

**Risks:** long threads fill the board, which has a limit of 4 MiB.
