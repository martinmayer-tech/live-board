---
title: "Verification Report - 0000160-more-to-place"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000160-more-to-place

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1, AC-2 | `src/canvas-web/src/test-req-001-more-shapes.test.ts`, `test-req-001-shape-path.test.ts`, and `test-req-001-connector-line.test.ts` |
| REQ-001 AC-3 | `src/board-model/test/test-req-001-more-to-place.test.ts` |
| REQ-002 AC-1 to AC-3 | `src/canvas-web/src/test-req-002-code-blocks.test.ts` |
| REQ-003 AC-1 to AC-3 | `src/canvas-web/src/test-req-003-icons-and-emoji.test.ts` |
| REQ-004 AC-1 to AC-3 | `src/canvas-web/src/test-req-004-notes-and-grid.test.ts` |
| All four | `src/canvas-web/e2e/test-req-001-more-to-place.spec.ts`, with axe-core on each new panel |

The whole browser suite passes with 93 tests in Chromium.

## Found on the way

- The panel showed letters in place of the first icons. The type check found it, and a test now holds it.
- The agent wrote the schema proposal after the code, not before it. The change only adds.

## Not done

- Cards for web links moved to the media bundle, with the other embeds.
