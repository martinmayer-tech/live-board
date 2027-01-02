---
title: "Verification Report - 0000159-open-links"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000159-open-links

## Results

The tests ran on 2027-01-02, with PostgreSQL 16 and Keycloak 26.4.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1 to AC-5 | `src/sync-server/test/test-req-001-open-links.test.ts`, `src/canvas-web/src/test-req-001-open-links.test.ts`, and `e2e-auth/test-req-001-open-links.spec.ts` |
| REQ-002 AC-1 to AC-4 | The same files |
| REQ-003 AC-1, AC-2 | `src/sync-server/test/test-req-001-open-links.test.ts` |
| REQ-003 AC-3 | `e2e-auth/test-req-001-open-links.spec.ts` |
| REQ-004 AC-1 to AC-3 | `src/canvas-web/src/test-req-001-open-links.test.ts`, and `test-req-002-frame-rule.test.ts` |

axe-core finds nothing on the link form, the questions to a guest, and the board of a commenter.

## Found on the way

- A host name may hold a semicolon by the URL rules. The check of a framing site now refuses it, because it would start a new rule.

## Not done

- No image with a framing site was built. The filter ran over `nginx.conf` with two sites, and CI builds the image without one.
