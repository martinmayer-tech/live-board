---
title: "Verification Report - 0000165-documents"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000165-documents

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1, AC-2 | `src/board-model/test/test-req-001-documents.test.ts` and `src/canvas-web/src/test-req-001-documents.test.ts` |
| REQ-002 AC-1 to AC-3 | `src/canvas-web/src/test-req-001-documents.test.ts`, and `src/canvas-web/e2e/test-req-001-documents.spec.ts` with two browsers and axe-core |
| REQ-003 AC-1 to AC-3 | `src/canvas-web/src/test-req-001-documents.test.ts` and `src/canvas-web/e2e/test-req-001-documents.spec.ts` |

## Found on the way

- Quick typing made one long step of undo. A new line and each button now end a step.
- A late event of the browser closed a document that a person had opened again.
- The rail had grown taller than a window of 720 pixels.
- A hostile line of 50,000 characters would have slowed the page, so a long line shows its marks as they are.

## Not done

- No person has used the editor with a screen reader or on a phone.
