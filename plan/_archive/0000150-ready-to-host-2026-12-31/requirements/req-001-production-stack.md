---
title: "Requirement: REQ-001 - A stack for a server"
summary: "One person puts Live Board on a server with HTTPS, passwords, and backups."
status: "active"
version: "0.109.0"
---
# Requirement: REQ-001 - A stack for a server

**Feature:** 0000150-ready-to-host
**Source:** thirteenth goal, ADR-0131

## Acceptance Criteria

- [x] AC-1: A script writes the settings with new secrets, shows none, and never replaces a file.
- [x] AC-2: Only the proxy and the audio are public. Each service has limits, and each database account has a password.
- [x] AC-3: A backup holds both databases, and a restore brings them back.
