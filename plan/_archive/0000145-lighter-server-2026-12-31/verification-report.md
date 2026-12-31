---
title: "Verification Report - 0000145-lighter-server"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000145-lighter-server

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 to AC-4 | `src/sync-server/test/test-req-001-working-copy.test.ts` |
| REQ-001 | budget of the owner | `src/sync-server/test/test-req-001-owner-limits.test.ts` |
| REQ-002 | AC-1 to AC-3 | `src/sync-server/test/test-req-002-sync-bytes.test.ts` |
| REQ-003 | AC-1 to AC-3 | `src/sync-server/test/test-req-003-shared-feed.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `sync-server` 459 pass with PostgreSQL 16, and `agent-mcp` 41 pass |
| Coverage of `sync-server` | 95.08% of statements, 90.83% of branches |
| Agent edit on a board of 1,258,606 bytes, mean of 50 | 12.77 ms before, 0.27 ms after |

## Not checked here

- The memory use of many boards with working copies at the same time.
