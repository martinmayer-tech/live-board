---
title: "Verification Report - 0000148-see-and-find"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000148-see-and-find

## Results

| Requirement | Test |
|-------------|------|
| REQ-001 | `src/canvas-web/src/test-req-001-find-words.test.ts`, `src/canvas-web/e2e/test-req-001-see-and-find.spec.ts` |
| REQ-002 | `src/canvas-web/src/test-req-002-small-map.test.ts`, `src/canvas-web/e2e/test-req-001-see-and-find.spec.ts` |
| REQ-003 | `src/canvas-web/src/test-req-003-live-cursors.test.ts`, `src/canvas-web/e2e/test-req-001-see-and-find.spec.ts` |
| REQ-004 | `src/canvas-web/src/test-req-004-say-and-react.test.ts`, `src/board-model/test/test-req-003-presence-extras.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 324, `canvas-web` 657, `sync-server` 459, and `agent-mcp` 41 pass |
| Browser tests in Chromium | 77 pass |
| axe-core, WCAG 2.2 AA | no fault with the search, the talk bar, or the map open |

## Not checked here

- How a screen reader says the words of others to a real person.
