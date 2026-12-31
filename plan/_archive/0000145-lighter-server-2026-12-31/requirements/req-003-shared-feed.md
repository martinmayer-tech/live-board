---
title: "Requirement: REQ-003 - One feed for all streams"
summary: "Event streams share the work of a board, and one person holds a limited number."
status: "active"
version: "0.106.0"
---
# Requirement: REQ-003 - One feed for all streams

**Feature:** 0000145-lighter-server
**Source:** backlog 0000111

## Acceptance Criteria

- [x] AC-1: The server builds the message once per board and window, for every stream.
- [x] AC-2: A slow reader misses lists, and gets the latest one once it has caught up.
- [x] AC-3: All tokens of one person hold at most 25 streams, and others keep theirs.
