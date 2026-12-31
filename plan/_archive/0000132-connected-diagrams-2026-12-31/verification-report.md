---
title: "Verification Report - 0000132-connected-diagrams"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000132-connected-diagrams

## Results

| Criterion | Test |
|-----------|------|
| AC-1 a line follows its object | `src/canvas-web/e2e/test-req-001-connected-diagrams.spec.ts` |
| AC-2 growth by dot and key | `src/canvas-web/e2e/test-req-001-connected-diagrams.spec.ts` |
| AC-3 label, route, and moved end | `src/canvas-web/e2e/test-req-001-connected-diagrams.spec.ts` |
| AC-4 a deleted object | `src/board-model/test/test-req-001-connectors.test.ts` |

## Corrections

- A click on a bar kept the keyboard, so the next key missed the board. The board now takes it back after a click with a pointer.
- An open panel covered the end of the next line. A new selection now closes it.
- A step between two objects turned at one end rather than halfway. The order of the candidate lines changed.
- The first route tests started at the origin and hid sign mistakes. Each route now runs in eight orientations away from it.

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 237, `canvas-web` 468, `sync-server` 366, `agent-mcp` 34. The PostgreSQL tests skip there |
| E2E | 50 ordinary and 18 voice tests pass. CI runs the sign-in tests |
| Mutation of `board-model` | 94.29% against a floor of 93% |
