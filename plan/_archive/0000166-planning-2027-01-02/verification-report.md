---
title: "Verification Report - 0000166-planning"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000166-planning

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1, AC-2 | `src/board-model/test/test-req-001-plans.test.ts` and `src/canvas-web/src/test-req-002-plan.test.ts` |
| REQ-001 AC-3 | Both files above, and the estimate in `src/canvas-web/e2e/test-req-002-plan.spec.ts` |
| REQ-002 AC-1 to AC-3 | `src/canvas-web/src/test-req-002-plan.test.ts`, and the lanes and the table in `src/canvas-web/e2e/test-req-002-plan.spec.ts` with axe-core |
| REQ-003 AC-1, AC-2 | `src/canvas-web/src/test-req-002-plan.test.ts`, and the timeline in `src/canvas-web/e2e/test-req-002-plan.spec.ts` with axe-core |

A plan of 500 tasks opened in under one second here, in each view.

## Found on the way

- A status from a panel left the card in the wrong column of a kanban board. The card now moves.
- Rows changed their order under the pointer during a drag. They now rest until the drag ends.

## Not done

- No real team has run a project with the plan.
