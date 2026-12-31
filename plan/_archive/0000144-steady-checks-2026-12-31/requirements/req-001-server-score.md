---
title: "Requirement: REQ-001 - A score after each run"
summary: "The mutation run of the server ends inside its limit and gives a score."
status: "active"
version: "0.105.0"
---
# Requirement: REQ-001 - A score after each run

**Feature:** 0000144-steady-checks
**Source:** backlog 0000112

## Acceptance Criteria

- [x] AC-1: Six jobs share the files of `sync-server`, and one job gives the score against the present floor.
- [x] AC-2: A newer commit on `main` stops the run of an older one.
