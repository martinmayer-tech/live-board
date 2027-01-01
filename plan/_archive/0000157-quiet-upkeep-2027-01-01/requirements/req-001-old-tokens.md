---
title: "Requirement: REQ-001 - Old tokens"
summary: "Old token records go."
status: "active"
version: "0.116.0"
---
# Requirement: REQ-001 - Old tokens

**Feature:** 0000157-quiet-upkeep
**Source:** thirteenth goal, ADR-0131

## Acceptance Criteria

- [x] AC-1: The server deletes a record 30 days after the last day of its token, and a token without a record opens nothing.
- [x] AC-2: A list holds at most 200 records, live ones first.
