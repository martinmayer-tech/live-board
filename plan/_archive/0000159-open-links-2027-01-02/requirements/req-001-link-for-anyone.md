---
title: "Requirement: REQ-001 - A link for anyone"
summary: "An owner opens a board to everyone who holds its link."
status: "active"
version: "0.117.0"
---
# Requirement: REQ-001 - A link for anyone

**Feature:** 0000159-open-links
**Source:** fourteenth goal, ADR-0142

## Acceptance Criteria

- [x] AC-1: The owner creates a link to view, comment, or edit, with an end date or none. Nobody else can create, read, or close it.
- [x] AC-2: A visitor gives a name and enters with no account. Others see the name with "(guest)" after it.
- [x] AC-3: A password keeps a visitor out until it is right. Tries have a cap.
- [x] AC-4: A closed link, a new password, or a passed end date closes the connections of its guests. A new role applies at once.
- [x] AC-5: A member who opens the link enters with their own account and role.
