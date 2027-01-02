---
title: "Verification Report - 0000169-media"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000169-media

## Results

The tests ran on 2027-01-02.

| Requirement | Test |
|-------------|------|
| REQ-001 AC-1, AC-3 | `src/canvas-web/src/test-req-001-media.test.ts` and `src/canvas-web/e2e/test-req-001-media.spec.ts`, with answers that the test gives in place of the sites |
| REQ-001 AC-2 | `src/sync-server/test/test-req-001-link-preview.test.ts` |
| REQ-002 AC-1 to AC-3 | `src/canvas-web/e2e/test-req-001-media.spec.ts`, with a video that the browser records and a fake microphone |
| REQ-002 AC-4 | `src/sync-server/test/test-req-002-media.test.ts`, against PostgreSQL too |
| REQ-003 AC-1 to AC-3 | `src/canvas-web/src/test-req-003-crop-and-pages.test.ts` and `src/canvas-web/e2e/test-req-001-media.spec.ts` |

The browser tests check the pages with axe-core, and the built page under its own policy.

## Found on the way

- A crop and its way back changed the size of a picture by a hair. The box now follows the steps that the picture stores.

## Not done

- No player of a real site loaded, and no real web page gave a preview. This network blocks them.
