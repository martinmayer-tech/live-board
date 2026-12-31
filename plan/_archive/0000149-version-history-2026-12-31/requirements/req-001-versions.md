---
title: "Requirement: REQ-001 - Versions that come by themselves"
summary: "The server keeps older states of each board without anyone asking."
status: "active"
version: "0.108.0"
---
# Requirement: REQ-001 - Versions that come by themselves

**Feature:** 0000149-version-history
**Source:** thirteenth goal, ADR-0131

## Acceptance Criteria

- [x] AC-1: A store keeps the state that it replaces, once in 5 minutes of work.
- [x] AC-2: Rules for the newest, for hours, and for days decide what stays, and a burst never pushes out earlier days.
- [x] AC-3: Named versions stay until someone deletes them, up to 30 for each board.
