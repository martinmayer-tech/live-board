---
title: "Requirement: REQ-002 - A budget of update bytes"
summary: "A person can't send full boards without end."
status: "active"
version: "0.106.0"
---
# Requirement: REQ-002 - A budget of update bytes

**Feature:** 0000145-lighter-server
**Source:** backlog 0000100

## Acceptance Criteria

- [x] AC-1: A person past the budget loses the board connection, with reason `sync-rate-limited`.
- [x] AC-2: Another person on the board still edits.
- [x] AC-3: A board near the size cap syncs eight times within the default budget.
