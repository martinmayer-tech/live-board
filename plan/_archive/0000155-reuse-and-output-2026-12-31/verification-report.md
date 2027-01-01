---
title: "Verification Report - 0000155-reuse-and-output"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000155-reuse-and-output

## Results

| Requirement | Test |
|-------------|------|
| REQ-001 | `src/sync-server/test/test-req-001-own-templates.test.ts`, `src/canvas-web/src/test-req-001-own-templates.test.ts`, `src/canvas-web/e2e-auth/test-req-001-own-templates.spec.ts` |
| REQ-002 | `src/canvas-web/src/test-req-002-pdf-file.test.ts`, `src/canvas-web/src/test-req-001-own-templates.test.ts`, `src/canvas-web/e2e/test-req-001-pictures-and-files.spec.ts` |
| REQ-003 | `src/canvas-web/src/test-req-001-pictures.test.ts`, `src/canvas-web/src/test-req-002-board-editor.test.ts`, `src/canvas-web/e2e-auth/test-req-001-own-templates.spec.ts` |
| REQ-004 | `src/sync-server/test/test-req-001-size-check.test.ts`, `src/agent-mcp/test/test-req-002-agent-response-bounds.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Chromium suite | 83 of 84 pass, and the axe test passes after a fix of the menu |
| Sign-in suite | 15 of 15 pass |
| `pypdf` in strict mode | opens the PDF with 2 pages |
| 15,000 objects in Chromium | a drag costs 18.5 ms of script per step, and a zoom 14 ms |

## Not done

- Templates for a group.
- Text that a reader can select in the PDF.
