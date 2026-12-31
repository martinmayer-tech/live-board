---
title: "ADR 0125: A deleted board keeps its name"
summary: "The owner deletes a board for everyone. Its name stays closed for good, and the server erases the contents after 30 days."
status: "accepted"
component: "sync-server"
version: "0.104.0"
---
# ADR-0125 - A deleted board keeps its name

**Feature:** 0000143-board-care
**Decided by:** agent
**Date:** 2026-12-31T10:35:25Z

## Context

The home page only grew. An owner had no way to remove a board, and a member had no way off one. A board without members takes the next person as its owner. A delete of the rows alone would then give the contents to a stranger.

## Decision

- `DELETE /api/v1/boards/{id}` removes every member and invite, and adds a row to `board_deletions`. One transaction does all of it.
- Nobody claims or joins a name in `board_deletions`. The answer is `not-a-member`, as for any other board.
- Each server closes the open connections of the former members, as for a removal (ADR-0099).
- The contents stay for 30 days, so an operator can bring a board back. A server erases them at its start, and then once a day.
- A member or viewer leaves with `DELETE /members/{userId}` for their own account. The owner deletes the board, and can't leave it.
- A copy is a board file that a new board reads. The page of the person does it, so the server gains no route.
- Without sign-in, nobody owns a board. The home page only forgets it.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Erase at once | Nothing to clean up | One wrong press loses all work | People make mistakes |
| A bin on the home page | The owner brings a board back | More pages and roles for a rare need | An operator can do it |
| A copy on the server | Fast for large boards | A new route, and a second path for pictures | The board file does it already |

## Consequences

**Positive:** the home page holds only the boards that a person wants.

**Negative:** a copy leaves out comments, votes, and members.

**Risks:** an offline copy of a deleted board stays in the browser of a former member.
