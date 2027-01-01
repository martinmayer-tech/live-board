---
title: "Verification Report - 0000157-quiet-upkeep"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000157-quiet-upkeep

## Results

| Requirement | Test |
|-------------|------|
| REQ-001 | `src/sync-server/test/test-req-001-old-tokens.test.ts`, `src/sync-server/test/test-req-002-token-store.test.ts` |
| REQ-002 | `src/canvas-web/src/test-req-002-panels.test.ts`, `src/canvas-web/src/test-req-002-signed-in-page.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Both token stores, memory and PostgreSQL 16 | pass |
| `canvas-web` line coverage | 89.73 percent, from 86.9 |

## Not done

- `App.tsx` stays at 45 percent line coverage. The end-to-end suites cover the part that starts a board.
