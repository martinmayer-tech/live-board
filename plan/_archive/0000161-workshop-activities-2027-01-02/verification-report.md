---
title: "Verification Report - 0000161-workshop-activities"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000161-workshop-activities

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1 to AC-3 | `src/board-model/test/test-req-001-activities.test.ts`, and `src/canvas-web/src/test-req-001-activities.test.ts` |
| REQ-002 AC-1 to AC-3 | The same files |
| REQ-003 AC-1, AC-2 | The same files |
| REQ-004 AC-1, AC-2 | `src/canvas-web/src/test-req-004-board-music.test.ts`, and `test-req-001-activities.test.ts` |
| REQ-004 AC-3, AC-4 | `src/canvas-web/e2e/test-req-001-activities.spec.ts` |
| All four | The same browser file, with two people and axe-core |

## Found on the way

- The pills of a session lay over the tools at the left once there were many. They now fill rows of their own.

## Checks

The whole browser suite ran with 96 tests in Chromium. One failed on a file of the last bundle, and passes since its fix there.

## Not done

- Nobody listened to the music. The tests read its notes and their times.
