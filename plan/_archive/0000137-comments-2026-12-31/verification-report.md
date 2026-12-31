---
title: "Verification Report - 0000137-comments"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000137-comments

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 | `src/canvas-web/e2e/test-req-001-comments.spec.ts` |
| REQ-001 | AC-2 | `src/canvas-web/e2e/test-req-001-comments.spec.ts` |
| REQ-001 | AC-3 | `src/board-model/test/test-req-001-comments.test.ts` |
| REQ-001 | AC-4 | `src/board-model/test/test-req-001-comments.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 281 and `canvas-web` 598 pass |
| E2E | the 62 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- The board took the keyboard back from the new text field. The field now opens when the pointer lifts.
- The wheel zoomed the board over a list. It now scrolls the list.
