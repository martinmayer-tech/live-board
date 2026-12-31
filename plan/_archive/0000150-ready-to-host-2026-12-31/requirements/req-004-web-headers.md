---
title: "Requirement: REQ-004 - Safer headers"
summary: "The page tells browsers what it needs, and nothing more."
status: "active"
version: "0.109.0"
---
# Requirement: REQ-004 - Safer headers

**Feature:** 0000150-ready-to-host
**Source:** thirteenth goal, ADR-0131

## Acceptance Criteria

- [x] AC-1: Each response carries nosniff, a referrer rule, and a rule that leaves only the microphone.
- [x] AC-2: A build stops when an address of another computer has no TLS.
