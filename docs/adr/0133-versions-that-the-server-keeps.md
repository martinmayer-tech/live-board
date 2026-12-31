---
title: "ADR 0133: Versions that the server keeps by itself"
summary: "The server keeps an older state of each board every 5 minutes of work, and a page brings one back as an ordinary edit."
status: "accepted"
component: "sync-server"
version: "0.108.0"
---
# ADR-0133 - Versions that the server keeps by itself

**Feature:** 0000149-version-history
**Decided by:** agent
**Date:** 2026-12-31T21:42:35Z

## Context

One person can delete the work of everyone, and only that person can undo it. The archive of history resets has no page, and holds no state of a board that never needed a reset.

## Decision

- **When:** a store copies the row that it replaces to `board_versions`. It does so when the last automatic version is 5 minutes older than that row. The state from the end of the last visit is then safe before the next one changes it.
- **How long:** a board keeps the 6 newest automatic versions. It also keeps the last of each of 12 hours, and of each of 14 days, with work.
- **Names:** a person names any version, or the board as it is now. A board holds 30 names. The person who gave the name and the owner can delete it.
- **Back:** the page keeps the board as it is now. Then it makes the objects those of the version, in one transaction. Objects that are the same stay untouched. Undo takes it back.
- **Limits:** the board name, comments, votes, and the timer stay as they are.
- **Look:** a second board view draws the chosen version. It covers the private notes of that moment.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Copy the new state on each store | No rule about time | The end of the last visit can be missing | That state matters most |
| The server replaces the board | It works without a page | Every page reloads, and undo is lost | An ordinary edit does both better |
| Store only the changes | Less space | The history of Yjs has no place for deleted text | Each version must stand alone |

## Consequences

**Positive:** at most about 5 minutes of work can get lost, and undo still covers those for the person who made them.

**Negative:** a large, busy board can hold 62 versions of up to 4 MiB.

**Risks:** the list doesn't say who changed what.
