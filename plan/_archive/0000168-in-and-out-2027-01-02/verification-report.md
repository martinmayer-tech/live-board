---
title: "Verification Report - 0000168-in-and-out"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000168-in-and-out

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1, AC-2 | `src/board-model/test/test-req-001-csv.test.ts`, `src/canvas-web/src/test-req-001-rows.test.ts`, and `src/canvas-web/e2e/test-req-001-in-and-out.spec.ts` |
| REQ-001 AC-3 | `src/canvas-web/src/test-req-001-rows.test.ts`, `src/canvas-web/src/test-req-002-pdf-file.test.ts`, and a look at the page of a board with 400 notes |
| REQ-002 AC-1, AC-2 | `src/canvas-web/src/test-req-002-commands.test.ts`, and the browser test with axe-core |
| REQ-003 AC-1, AC-2 | `src/canvas-web/src/test-req-003-backup.test.ts`, and `src/canvas-web/e2e-auth/test-req-003-backup.spec.ts` against Keycloak |
| REQ-003 AC-3 | `src/sync-server/test/test-req-003-board-file.test.ts` |

The board with 400 notes was 4,384 pixels wide. Its page took 3.4 seconds and 3.2 MB.

## Found on the way

- The ZIP reader held the whole file in memory. It now reads a large file piece by piece.

## Not done

- No backup of many gigabytes ran.
