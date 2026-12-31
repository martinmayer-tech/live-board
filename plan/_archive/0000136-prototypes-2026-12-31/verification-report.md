---
title: "Verification Report - 0000136-prototypes"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000136-prototypes

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 | `src/canvas-web/e2e/test-req-001-prototypes.spec.ts` |
| REQ-001 | AC-2 | `src/canvas-web/src/test-req-001-prototypes.test.ts` |
| REQ-001 | AC-3 | `src/board-model/test/test-req-001-links.test.ts` |
| REQ-002 | AC-1 | `src/canvas-web/e2e/test-req-001-prototypes.spec.ts` |
| REQ-002 | AC-2 | `src/canvas-web/src/test-req-001-prototypes.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 273 and `canvas-web` 591 pass |
| E2E | the 60 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- The player overflowed the window by its padding, which hid the top of each screen.
- Each object of a linked group showed a mark. The largest one now carries the link.
