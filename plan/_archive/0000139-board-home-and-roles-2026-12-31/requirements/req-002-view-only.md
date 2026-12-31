---
title: "Requirement: REQ-002 - View only"
summary: "A viewer sees a board and changes nothing."
status: "active"
version: "0.100.0"
---
# Requirement: REQ-002 - View only

**Feature:** 0000139-board-home-and-roles
**Source:** US-002

## Acceptance Criteria

- [x] AC-1: A viewer sees the board and its changes, and gets no tool. The server drops what they write.
- [x] AC-2: The owner picks the role of an invite and of each member. A change takes effect at once.
- [x] AC-3: An agent token of a viewer only reads.
- [x] AC-4: The page knows its role before the server answers, and holds no change that a viewer may not send.
