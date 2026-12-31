---
title: "Verification Report - 0000139-board-home-and-roles"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000139-board-home-and-roles

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 | `src/sync-server/test/test-req-002-view-only.test.ts`, `src/canvas-web/src/test-req-001-home-page.test.ts`, `src/canvas-web/e2e-auth/test-req-004-board-members.spec.ts` |
| REQ-001 | AC-2 | `src/canvas-web/e2e/test-req-001-home-page.spec.ts`, `src/canvas-web/src/test-req-001-home-page.test.ts` |
| REQ-001 | AC-3 | `src/canvas-web/e2e/test-req-001-home-page.spec.ts`, `src/board-model/test/test-req-001-title.test.ts` |
| REQ-001 | AC-4 | `src/canvas-web/e2e/test-req-001-home-page.spec.ts`, `src/canvas-web/src/test-req-001-home-page.test.ts` |
| REQ-002 | AC-1 | `src/sync-server/test/test-req-002-view-only.test.ts`, `src/canvas-web/e2e/test-req-001-home-page.spec.ts`, `src/canvas-web/src/test-req-002-view-only.test.ts` |
| REQ-002 | AC-2 | `src/sync-server/test/test-req-002-view-only.test.ts`, `src/canvas-web/src/test-req-001-page-sync.test.ts`, `src/canvas-web/e2e-auth/test-req-004-board-members.spec.ts` |
| REQ-002 | AC-3 | `src/sync-server/test/test-req-002-view-only.test.ts` |
| REQ-002 | AC-4 | `src/canvas-web/src/test-req-002-view-only.test.ts`, `src/canvas-web/src/test-req-001-page-sync.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 286, `canvas-web` 661, and `sync-server` 426 pass, with PostgreSQL 16 |
| E2E | the 68 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- A group of chunks for PixiJS broke the built page. The page now loads the drawing code on demand, and that fix went into 0000135.
