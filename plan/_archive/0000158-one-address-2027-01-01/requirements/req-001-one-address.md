---
title: "Requirement: REQ-001 - One address"
summary: "The proxy of a server can take one address."
status: "active"
version: "0.116.1"
---
# Requirement: REQ-001 - One address

**Feature:** 0000158-one-address
**Source:** a red `compose` job on `main` after PR 38, ADR-0134

## Acceptance Criteria

- [x] AC-1: The proxy takes every address, or only the one in `LISTEN_ADDRESS`.
- [x] AC-2: The stack starts in CI beside a program that listens on `127.0.0.2:443`.
