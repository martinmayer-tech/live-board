---
title: "Verification Report - 0000142-touch-and-trackpad"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000142-touch-and-trackpad

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 | `src/canvas-web/src/test-req-001-gestures.test.ts` |
| REQ-001 | AC-2 | `src/canvas-web/e2e/test-req-001-gestures.spec.ts`, `src/canvas-web/src/test-req-001-gestures.test.ts` |
| REQ-001 | AC-3 | `src/canvas-web/src/test-req-001-gestures.test.ts` |
| REQ-002 | AC-1 | `src/canvas-web/src/test-req-002-mutation-parts.test.ts` |
| REQ-002 | AC-2 | `src/canvas-web/src/test-req-002-mutation-parts.test.ts` |
| REQ-002 | AC-3 | `src/canvas-web/src/test-req-002-mutation-parts.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `canvas-web` 632 pass, `sync-server` 433 pass |
| E2E | the 73 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- A press that the system ended used to finish, so a half-drawn shape stayed. It now goes.
