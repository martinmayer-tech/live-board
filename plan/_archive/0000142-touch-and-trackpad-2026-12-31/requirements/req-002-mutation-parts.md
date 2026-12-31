---
title: "Requirement: REQ-002 - Mutation run in parts"
summary: "The mutation tests of the page stay inside the time limit of CI as the page grows."
status: "active"
version: "0.103.0"
---
# Requirement: REQ-002 - Mutation run in parts

**Feature:** 0000142-touch-and-trackpad
**Source:** the run of pull request 22, which ended seven seconds before its limit

## Acceptance Criteria

- [x] AC-1: Each file that the config mutates falls in exactly one part.
- [x] AC-2: One score covers all parts, against the floor in `stryker.config.json`.
- [x] AC-3: A missing, empty, unfinished, or wrong part fails.
