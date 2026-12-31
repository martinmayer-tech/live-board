---
title: "Requirement: REQ-002 - Shared limits"
summary: "Each limit that components share stands in board-model alone."
status: "active"
version: "0.105.0"
---
# Requirement: REQ-002 - Shared limits

**Feature:** 0000144-steady-checks
**Source:** backlog 0000103

## Acceptance Criteria

- [x] AC-1: `board-model` holds one pattern for a board id and one for the id of an object.
- [x] AC-2: The other components hold no copy of either pattern, nor of the limits of a note.
