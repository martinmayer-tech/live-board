---
title: "Verification Report - 0000143-board-care"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000143-board-care

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 | `src/sync-server/test/test-req-002-member-routes.test.ts`, `src/sync-server/test/test-req-001-membership-store.test.ts`, `src/canvas-web/e2e-auth/test-req-004-board-members.spec.ts`, `src/canvas-web/src/test-req-001-home-and-session-controls.test.ts` |
| REQ-001 | AC-2 | `src/sync-server/test/test-req-002-member-routes.test.ts`, `src/canvas-web/src/test-req-001-home-page.test.ts`, `src/canvas-web/e2e-auth/test-req-004-board-members.spec.ts` |
| REQ-001 | AC-3 | `src/canvas-web/e2e/test-req-001-home-page.spec.ts`, `src/canvas-web/src/test-req-001-home-page.test.ts` |
| REQ-001 | AC-4 | `src/sync-server/test/test-req-001-membership-store.test.ts` |
| REQ-002 | AC-1 | `src/canvas-web/e2e/test-req-001-home-page.spec.ts`, `src/canvas-web/src/test-req-001-home-page.test.ts`, `src/canvas-web/src/test-req-001-page-controls.test.ts` |
| REQ-002 | AC-2 | `src/canvas-web/src/test-req-001-pictures.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `canvas-web` 697 and `sync-server` 438 pass, with PostgreSQL 16 |
| E2E | the 74 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- Since 0000141 the page draws only what shows, so a saved file missed the pictures off the screen. It now fetches them first.
