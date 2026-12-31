---
title: "Verification Report - 0000135-workshop-tools"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000135-workshop-tools

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1, AC-2 | `src/canvas-web/e2e/test-req-001-workshop-tools.spec.ts` |
| REQ-001 | AC-3 | `src/canvas-web/src/test-req-001-board-session.test.ts` |
| REQ-001 | AC-4 | `src/board-model/test/test-req-001-session.test.ts` |
| REQ-002 | AC-1, AC-2 | `src/canvas-web/e2e/test-req-001-workshop-tools.spec.ts` |
| REQ-002 | AC-3 | `src/board-model/test/test-req-001-session.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 270, `canvas-web` 557, and `sync-server` 366 pass. 35 need PostgreSQL and run in CI |
| E2E | the 58 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- Two people who followed each other would have zoomed out without end. A follower now shares no view.
- Two quick presses during a vote would have opened the note. They now count as two votes.
- The page's own chunk neared its limit of 500 kB. The page now loads the drawing code on demand, and its own chunk is about half as large.
