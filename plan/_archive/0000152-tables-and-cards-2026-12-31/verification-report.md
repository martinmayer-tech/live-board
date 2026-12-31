---
title: "Verification Report - 0000152-tables-and-cards"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000152-tables-and-cards

## Results

| Requirement | Test |
|-------------|------|
| REQ-001 | `src/board-model/test/test-req-001-table.test.ts`, `src/canvas-web/src/test-req-001-tables.test.ts`, `src/canvas-web/e2e/test-req-001-tables-and-cards.spec.ts` |
| REQ-002 | `src/board-model/test/test-req-002-card.test.ts`, `src/canvas-web/src/test-req-002-cards.test.ts`, `src/canvas-web/e2e/test-req-001-tables-and-cards.spec.ts` |
| REQ-003 | `src/canvas-web/src/test-req-002-cards.test.ts`, `src/canvas-web/e2e/test-req-001-tables-and-cards.spec.ts`, `src/agent-mcp/test/test-req-001-item-tools.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Chromium suite | 81 of 81 pass |
| Sign-in suite in Chromium with Keycloak 26.4.7 and LiveKit | 13 of 13 pass |
| Screens with a table, a kanban board, and the panels | right |
