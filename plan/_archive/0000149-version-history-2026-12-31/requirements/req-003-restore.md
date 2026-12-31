---
title: "Requirement: REQ-003 - Bring a version back"
summary: "The objects of a version return as one edit."
status: "active"
version: "0.108.0"
---
# Requirement: REQ-003 - Bring a version back

**Feature:** 0000149-version-history
**Source:** thirteenth goal, ADR-0131

## Acceptance Criteria

- [x] AC-1: Deleted and changed objects return, later ones go, and one undo takes it back.
- [x] AC-2: Objects that are the same stay untouched. The name, the comments, and the session stay.
