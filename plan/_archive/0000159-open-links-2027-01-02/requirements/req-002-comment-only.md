---
title: "Requirement: REQ-002 - Comment only"
summary: "A person comments on a board and changes nothing else."
status: "active"
version: "0.117.0"
---
# Requirement: REQ-002 - Comment only

**Feature:** 0000159-open-links
**Source:** fourteenth goal, ADR-0142

## Acceptance Criteria

- [x] AC-1: An owner gives the role to a member, an invite, or a link.
- [x] AC-2: The person starts a thread, answers, resolves, and deletes their own messages. The server drops every other change.
- [x] AC-3: The author of each comment is the account or the guest of the request.
- [x] AC-4: The server refuses the comments of a person who may only look.
