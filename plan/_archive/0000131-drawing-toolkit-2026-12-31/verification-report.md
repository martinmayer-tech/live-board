---
title: "Verification Report - 0000131-drawing-toolkit"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000131-drawing-toolkit

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 other browser | `src/canvas-web/e2e/test-req-002-drawing-toolkit.spec.ts` |
| REQ-001 | AC-2 outline press | `src/canvas-web/src/test-req-001-shape-path.test.ts` |
| REQ-001 | AC-3 malformed element | `src/board-model/test/test-req-001-elements.test.ts` |
| REQ-002 | AC-1 to AC-4 | `src/canvas-web/e2e/test-req-002-drawing-toolkit.spec.ts` |
| REQ-002 | AC-5 locks | `src/canvas-web/src/test-req-002-board-editor.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 210, `canvas-web` 426, and `sync-server` and `agent-mcp` pass. The PostgreSQL tests skip there |
| Line coverage | `board-model` 100%, `canvas-web` 84% |
| E2E | the 41 older tests and the 5 new ones pass |

CI runs the mutation tests, the PostgreSQL tests, and the other two browsers.

## Corrections

- The first style bar covered the old delete button, so the button moved into the bar.
- A wheel over a resize handle didn't zoom, so the overlay now passes it on.
- A panel ran off the bottom of a short window, so it now opens upwards there.
- Broken board data on the clipboard threw an error. The paste now takes the text.
- `test-req-001-pointer-input.test.ts` went, because its functions went. The editor tests cover the same behaviours.
