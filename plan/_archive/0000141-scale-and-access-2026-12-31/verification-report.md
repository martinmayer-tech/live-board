---
title: "Verification Report - 0000141-scale-and-access"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000141-scale-and-access

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 | `src/canvas-web/src/test-req-003-smooth-board-view.test.ts`, `src/canvas-web/src/test-req-001-board-sight.test.ts`, `src/board-model/test/test-req-001-item-reader.test.ts` |
| REQ-001 | AC-2 | `src/canvas-web/e2e/test-req-001-large-board.spec.ts` |
| REQ-002 | AC-1 | `src/canvas-web/src/test-req-002-keyboard-only.test.ts` |
| REQ-002 | AC-2 | `src/canvas-web/src/test-req-002-keyboard-only.test.ts` |
| REQ-003 | AC-1 | `src/canvas-web/e2e/test-req-003-axe.spec.ts` |
| REQ-003 | AC-2 | `src/canvas-web/e2e/test-req-003-axe.spec.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 317 and `canvas-web` 685 pass |
| E2E | the 72 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- A zoom stopped for every text that became readable. Text now follows once the zoom rests.
- `sync-server` strips types and refused a parameter property in `board-model`. The class now assigns its fields.
