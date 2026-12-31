---
title: "Verification Report - 0000144-steady-checks"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000144-steady-checks

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 | `src/sync-server/test/test-req-001-mutation-gate.test.ts`, `src/canvas-web/src/test-req-002-mutation-parts.test.ts` |
| REQ-001 | AC-2 | `src/sync-server/test/test-req-001-mutation-gate.test.ts` |
| REQ-002 | AC-1 | `src/board-model/test/test-req-003-address.test.ts` |
| REQ-002 | AC-2 | `src/sync-server/test/test-req-003-shared-limits.test.ts` |
| REQ-003 | AC-1 | `src/canvas-web/src/test-req-001-ci-safeguards.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 320, `agent-mcp` 41, `canvas-web` 638, and `sync-server` 441 pass, with PostgreSQL 16 |
| Secret scan | 65 commits, nothing found |
| Mutation of the smallest of 27 parts of the server | the run ends in 3 minutes 55 seconds and writes its report |

## Not checked here

- The six nightly jobs run for the first time after the merge.
