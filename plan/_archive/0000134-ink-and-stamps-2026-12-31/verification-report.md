---
title: "Verification Report - 0000134-ink-and-stamps"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000134-ink-and-stamps

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1, AC-2 | `src/canvas-web/e2e/test-req-001-ink-and-stamps.spec.ts` |
| REQ-001 | AC-3, AC-4 | `src/canvas-web/src/test-req-001-ink.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 253 and `canvas-web` 540 pass |
| Mutation of `board-model` | 93.96% |
| E2E | the 54 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- None.
