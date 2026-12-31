---
title: "Verification Report - 0000150-ready-to-host"
summary: "Each acceptance criterion checked by running the software."
---
# Verification report - 0000150-ready-to-host

## Results

| Requirement | Test |
|-------------|------|
| REQ-001 | `src/sync-server/test/test-req-001-production-stack.test.ts`, and the `compose` job of CI |
| REQ-002 | `src/sync-server/test/test-req-001-membership-store.test.ts`, `src/sync-server/test/test-req-002-member-routes.test.ts`, `src/canvas-web/src/test-req-004-member-panel.test.ts` |
| REQ-003 | `src/canvas-web/src/test-req-003-shared-computer.test.ts`, `src/canvas-web/e2e-auth/test-req-003-shared-computer.spec.ts` |
| REQ-004 | `src/canvas-web/src/test-req-002-frame-rule.test.ts`, `src/canvas-web/src/test-req-001-csp-policy.test.ts` |

## Checks on the development machine

| Check | Result |
|-------|--------|
| The stack of a server, with images built from the same sources | all 12 checks of `check.sh` pass |
| A person signs in over HTTPS and writes a note. The boards are deleted, and a restore brings the note back | pass |
| Sign-in suite in Chromium with Keycloak 26.4.7 and LiveKit | 13 of 13 pass |

No test used a public domain, a real certificate, or a real mail server.
