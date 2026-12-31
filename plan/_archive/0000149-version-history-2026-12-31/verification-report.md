---
title: "Verification Report - 0000149-version-history"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000149-version-history

## Results

| Requirement | Test |
|-------------|------|
| REQ-001 | `src/sync-server/test/test-req-001-versions.test.ts`, on PostgreSQL 16 and in memory |
| REQ-002 | `src/sync-server/test/test-req-001-versions.test.ts` |
| REQ-003 | `src/board-model/test/test-req-003-restore.test.ts` |
| REQ-004 | `src/canvas-web/src/test-req-004-version-history.test.ts`, `src/canvas-web/e2e/test-req-004-version-history.spec.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| Lint and typecheck | pass |
| Unit tests | `board-model` 330, `canvas-web` 671, `sync-server` 482 pass |
| Browser test of the history in Chromium | pass, with no axe-core fault while the window is open |
