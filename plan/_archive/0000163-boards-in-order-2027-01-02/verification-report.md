---
title: "Verification Report - 0000163-boards-in-order"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000163-boards-in-order

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1 to AC-4 | `src/sync-server/test/test-req-001-spaces.test.ts` with PostgreSQL, and `src/canvas-web/src/test-req-002-board-shelf.test.ts` |
| REQ-002 AC-1 to AC-3 | The same files, and `src/board-model/test/test-req-004-digest.test.ts` |
| REQ-003 AC-1, AC-2 | The first two files |
| REQ-004 AC-1, AC-2 | All three files |
| REQ-001 to REQ-004 | `src/canvas-web/e2e-auth/test-req-001-spaces.spec.ts`, with two people, Keycloak, and axe-core |

## Found on the way

- A search for a part of an object id found the board. The ids now stand in a column of their own.
- One long text that didn't fit kept every later object out of the words of a board. The server now goes on with the rest.
- The bin said 31 days for a board that went a second ago.

## Not done

- No person has used a space with a real team.
