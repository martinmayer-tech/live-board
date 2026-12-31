---
title: "Requirement: REQ-001 - Draw"
summary: "Shapes and text blocks on the board, with style and text."
status: "active"
version: "0.92.0"
---
# Requirement: REQ-001 - Draw

**Feature:** 0000131-drawing-toolkit
**Source:** US-001

## Acceptance Criteria

- [x] AC-1: A shape with text and colour shows in the other browser.
- [x] AC-2: A press beside a diamond, inside its box, reaches what lies under it.
- [x] AC-3: A malformed element from a peer never stops the board.

## Input Validation

- Input source: other people's Yjs updates, and pasted JSON.
- Failure behaviour: the field gives its fallback, or the item is left out.
