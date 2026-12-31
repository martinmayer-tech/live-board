---
title: "Requirement: REQ-001 - An edit at its own cost"
summary: "An agent edit costs its own size, and several edits share one store."
status: "active"
version: "0.106.0"
---
# Requirement: REQ-001 - An edit at its own cost

**Feature:** 0000145-lighter-server
**Source:** backlog 0000099

## Acceptance Criteria

- [x] AC-1: The first edit copies the board. Later ones use a copy that follows it.
- [x] AC-2: A refused or failed edit leaves nothing behind for the next one.
- [x] AC-3: The copy goes after 30 quiet seconds, or with its board.
- [x] AC-4: Edits in a row share one store, and a server that stops stores them first.
