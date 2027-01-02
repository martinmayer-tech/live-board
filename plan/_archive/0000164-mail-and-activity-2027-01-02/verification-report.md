---
title: "Verification Report - 0000164-mail-and-activity"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000164-mail-and-activity

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1 to AC-3 | `src/sync-server/test/test-req-001-news-by-mail.test.ts` with PostgreSQL and an SMTP server in the test, and `src/canvas-web/src/test-req-003-work-and-mail.test.ts` |
| REQ-002 AC-1 to AC-3 | `src/sync-server/test/test-req-002-calls.test.ts`, `src/board-model/test/test-req-002-named.test.ts`, and `src/canvas-web/src/test-req-002-names-on-the-board.test.ts` |
| REQ-003 AC-1 to AC-3 | `src/sync-server/test/test-req-003-activity.test.ts` and `src/canvas-web/src/test-req-003-work-and-mail.test.ts` |
| REQ-004 AC-1, AC-2 | `src/canvas-web/src/test-req-002-names-on-the-board.test.ts` |
| REQ-001 to REQ-004 | `src/canvas-web/e2e-auth/test-req-001-news-by-mail.spec.ts`, with two people, Keycloak, a mailbox, and axe-core |

## Found on the way

- A mail server that refuses STARTTLS looked like a fault of one address, so the server dropped the mail. It now waits.
- A call that the person had seen came back with an older answer of the server.
- Two lists covered each other in one corner.
- The longer bar of a selected object covered the choice of shapes. The choice now lies on top.

## Not done

- No mail has gone through a public mail server.
