---
title: "Verification Report - 0000138-pictures-and-export"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000138-pictures-and-export

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 | `src/canvas-web/e2e/test-req-001-pictures-and-files.spec.ts`, `src/sync-server/test/test-req-001-pictures.test.ts` |
| REQ-001 | AC-2 | `src/canvas-web/e2e/test-req-001-pictures-and-files.spec.ts`, `src/sync-server/test/test-req-001-pictures.test.ts` |
| REQ-001 | AC-3 | `src/canvas-web/e2e/test-req-001-pictures-and-files.spec.ts`, `src/sync-server/test/test-req-001-pictures.test.ts` |
| REQ-002 | AC-1 | `src/canvas-web/e2e/test-req-001-pictures-and-files.spec.ts` |
| REQ-002 | AC-2 | `src/canvas-web/e2e/test-req-001-pictures-and-files.spec.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 283, `canvas-web` 627, and `sync-server` 412 pass, with PostgreSQL 16 |
| E2E | the 66 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- The comments button covered the share menu. The menu now lies on top.
