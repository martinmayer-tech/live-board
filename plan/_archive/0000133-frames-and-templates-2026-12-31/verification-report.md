---
title: "Verification Report - 0000133-frames-and-templates"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000133-frames-and-templates

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 to AC-3 | `src/canvas-web/src/test-req-001-frames.test.ts` |
| REQ-002 | AC-1 other browser | `src/canvas-web/e2e/test-req-002-frames-and-templates.spec.ts` |
| REQ-002 | AC-1 undo, and AC-2 | `src/canvas-web/src/test-req-001-frames.test.ts` |
| REQ-002 | AC-3 Escape | `src/canvas-web/e2e/test-req-002-frames-and-templates.spec.ts` |
| REQ-002 | AC-3 search, and AC-4 | `src/canvas-web/src/test-req-002-templates.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 237 and `canvas-web` 525 pass |
| E2E | the 52 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- A branch of the first flowchart template crossed another step. A test now checks every template for that.
