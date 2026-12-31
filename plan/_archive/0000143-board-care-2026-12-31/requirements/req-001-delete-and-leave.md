---
title: "Requirement: REQ-001 - Delete and leave"
summary: "People take a board off their list, and an owner deletes it for everyone."
status: "active"
version: "0.104.0"
---
# Requirement: REQ-001 - Delete and leave

**Feature:** 0000143-board-care
**Source:** US-001 and US-002

## Acceptance Criteria

- [x] AC-1: Only the owner deletes a board. Its open pages and streams close, and nobody opens or claims it again.
- [x] AC-2: A member or viewer leaves a board. Nobody else goes.
- [x] AC-3: Without sign-in, the home page forgets a board.
- [x] AC-4: The server erases the contents of a deleted board after 30 days, and no other board.
