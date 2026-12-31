---
title: "Verification Report - 0000151-rich-notes"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000151-rich-notes

## Results

| Requirement | Test |
|-------------|------|
| REQ-001 | `src/board-model/test/test-req-001-rich-text.test.ts`, `src/canvas-web/src/test-req-001-format-text.test.ts`, `src/canvas-web/src/test-req-001-rich-layout.test.ts`, `src/canvas-web/e2e/test-req-001-rich-notes.spec.ts` |
| REQ-002 | `src/board-model/test/test-req-002-note-tags.test.ts`, `src/canvas-web/src/test-req-002-note-tags.test.ts`, `src/canvas-web/src/test-req-001-rich-layout.test.ts` |
| REQ-003 | `src/canvas-web/src/test-req-002-note-tags.test.ts`, `src/canvas-web/e2e-auth/test-req-004-board-members.spec.ts`, `src/sync-server/test/test-req-001-item-routes.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Chromium suite | 79 of 79 pass |
| Sign-in suite in Chromium with Keycloak 26.4.7 and LiveKit | 13 of 13 pass |
| Screens with styled notes, shapes, a text block, and a connector | right |
