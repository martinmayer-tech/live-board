---
title: "Verification Report - 0000162-present-and-record"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000162-present-and-record

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1 to AC-3 | `src/canvas-web/src/test-req-001-slides.test.ts`, and `src/board-model/test/test-req-001-walk.test.ts` |
| REQ-002 AC-1 to AC-3 | The same files |
| REQ-003 AC-1 to AC-3 | `src/canvas-web/src/test-req-003-walks.test.ts`, and `src/sync-server/test/test-req-003-walks.test.ts` with PostgreSQL |
| REQ-004 AC-1, AC-2 | `src/canvas-web/src/test-req-001-open-links.test.ts` |
| REQ-001 to REQ-003 | `src/canvas-web/e2e/test-req-001-present-and-record.spec.ts`, with two people and axe-core |

A separate reader, `jsqr`, read a code with the length of a real link, and gave the same address.

## Found on the way

- The bar of a walk lay over the panel of slides. The panel now closes while a walk records or plays.

## Not done

- No phone scanned the code from a real screen.
- Nobody listened to a recorded voice. A test microphone gave the sound, and the browser played it.
