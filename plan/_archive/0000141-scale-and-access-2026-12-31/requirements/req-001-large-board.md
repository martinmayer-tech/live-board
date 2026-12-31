---
title: "Requirement: REQ-001 - Large board"
summary: "A board with 2,000 objects stays smooth."
status: "active"
version: "0.102.0"
---
# Requirement: REQ-001 - Large board

**Feature:** 0000141-scale-and-access
**Source:** US-001

## Acceptance Criteria

- [x] AC-1: The page draws only what shows, renders only after a change, and reads only what changed.
- [x] AC-2: With 2,000 objects, the script time of a pan at 100% fits in 16 ms. A drag gets 25 ms. A zoom and a pan of the whole board get 33 ms.
