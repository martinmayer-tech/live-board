---
title: "Verification Report - 0000167-diagrams-pro"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000167-diagrams-pro

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1 to AC-3 | `src/board-model/test/test-req-001-shaped-lines.test.ts`, `src/canvas-web/src/test-req-001-bent-lines.test.ts`, and `src/canvas-web/e2e/test-req-001-pro-diagrams.spec.ts` |
| REQ-002 AC-1 to AC-3 | `src/board-model/test/test-req-002-lanes-and-layers.test.ts`, `src/canvas-web/src/test-req-002-lanes-layers-classes.test.ts`, and the browser test with axe-core |
| REQ-003 AC-1, AC-2 | `src/board-model/test/test-req-003-diagram-languages.test.ts` |
| REQ-003 AC-3, AC-4 | `src/canvas-web/src/test-req-003-diagram-files.test.ts`, and the browser test |

The readers also opened ten Visio files and one draw.io file from open packages. The largest gave 590 objects on two pages.

## Found on the way

- A Visio file held one id twice, and the import stopped. The reader now keeps both shapes.
- A mind map changed the order of its branches. It now keeps the order of the text.
- A class with the name `Page`, `Link`, or `Note` vanished from a diagram. Words of a language now count as names too.
- The arch of a line that ran down went to the wrong side.

## Not done

- No diagram from a real company went through the readers.
