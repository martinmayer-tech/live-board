---
title: "Verification Report - 0000140-agent-parity"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000140-agent-parity

## Results

| Requirement | Criterion | Test |
|-------------|-----------|------|
| REQ-001 | AC-1 | `src/sync-server/test/test-req-001-item-routes.test.ts`, `src/agent-mcp/test/test-req-001-item-tools.test.ts`, `src/board-model/test/test-req-001-facts.test.ts` |
| REQ-001 | AC-2 | `src/sync-server/test/test-req-001-item-routes.test.ts`, `src/agent-mcp/test/test-req-001-item-tools.test.ts` |
| REQ-001 | AC-3 | `src/sync-server/test/test-req-001-item-routes.test.ts`, `src/board-model/test/test-req-001-facts.test.ts` |
| REQ-002 | AC-1 | `src/board-model/test/test-req-002-diagram.test.ts` |
| REQ-002 | AC-2 | `src/board-model/test/test-req-002-diagram.test.ts`, `src/board-model/test/test-req-002-diagram-routes.test.ts` |
| REQ-002 | AC-3 | `src/canvas-web/e2e/test-req-002-diagram-page.spec.ts`, `src/canvas-web/src/test-req-002-diagram-page.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 314, `canvas-web` 663, `sync-server` 433, and `agent-mcp` 41 pass, with PostgreSQL 16 |
| E2E | the 69 ordinary tests pass. CI runs the voice and sign-in tests |

## Corrections

- Long links ran through boxes. Each link now picks the sides that give a clear way.
- A link back lay on the link forward. A link now pays for each pixel that it shares.
