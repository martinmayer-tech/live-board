---
title: "Test coverage - canvas-web"
summary: "Unit and end-to-end test counts, the commands that produce them, and the sync latency."
---
# Test coverage

## Mutation score

`pnpm run mutation` runs Stryker on `src/` (ADR-0082). It fails below the break threshold. App CI runs it on each pull request, in six `mutation-part` jobs. The job `mutation-score` gives one score for all of them (ADR-0126).

| Measured on 2026-12-31 | Break threshold |
|------------------------|-----------------|
| 76.41% | 63% |

## Measured coverage

`pnpm run test` in this package measures V8 coverage of `src/` (ADR-0081). It fails below the floor. ADR-0087 raised the floors to the measured figures.

| Metric | Measured on 2026-12-28 | Floor |
|--------|------------------------|-------|
| Lines | 80.47% | 76% |
| Branches | 78.05% | 70% |
| Functions | 77.63% | 71% |
| Statements | 78.96% | 74% |

Counts from the run on 2026-12-12.

| Suite | Command | Result |
|---|---|---|
| Unit | `cd src/canvas-web && pnpm exec vitest run` | 76 passed in 24 files |
| End-to-end | `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium timeout 300 pnpm exec playwright test` in `src/canvas-web` | 45 passed |
| Sign-in | `KEYCLOAK_ADMIN_PASSWORD=... pnpm exec playwright test -c playwright.auth.config.ts` in `src/canvas-web`, with Keycloak on port 8080 | 3 passed |

The unit tests cover the board name (REQ-002) and the camera (REQ-003). The end-to-end tests cover REQ-004 AC-1 to AC-3 and NFR-001 of 0000001. They also cover REQ-002 AC-1 and AC-2 of 0000002, the offline copy. The sign-in suite covers REQ-002 AC-1 and AC-2 of 0000003.

For 0000004, the unit tests cover the cursor throttle and the remote cursor list (REQ-003 AC-3). `e2e/test-req-003-live-cursors.spec.ts` holds 3 tests in two browser contexts. They cover REQ-003 AC-1 and AC-2, and check that a person never sees their own cursor. `e2e-auth/test-req-003-signed-in-cursors.spec.ts` checks that two signed-in people see each other's names. The global setup creates three users with random passwords. The sign-in test uses Ada Tester. The cursor test uses Grace Tester and Alan Tester, so no account signs in from two workers at once.

For 0000023, `src/test-req-001-pointer-input.test.ts` holds 3 tests for the hit test, the note drag, and the pan drag. `src/test-req-002-view-layout.test.ts` holds 3 tests for wheel steps, the grid, and the editor box. `src/test-req-003-note-diff.test.ts` holds 2 tests. One checks the diff sets, and one checks that one edit among 200 notes needs one redraw. The live notes end-to-end tests cover the redraw in a browser.

For 0000026, `src/test-req-001-csp-policy.test.ts` holds 4 tests. They cover REQ-001 AC-1 to AC-3 and a sync URL that does not parse. `src/test-req-002-frame-rule.test.ts` checks the nginx frame rule. `src/test-req-003-bundle-hooks.test.ts` builds the page and checks that no script holds either hook name. `e2e/test-req-002-csp-board.spec.ts` holds 2 tests on the built page. Both fail on any policy violation. `e2e/test-req-003-no-test-hooks.spec.ts` holds 2 tests. One checks the built page has no hooks, and one checks the dev server page has both.

For 0000027, `src/test-req-002-note-selection.test.ts` holds 3 tests for `selectAt` and `selectionKey`. `e2e/test-req-003-delete-in-browser.spec.ts` holds 4 tests. They cover REQ-003 AC-1 to AC-3 and check that Backspace in the editor edits text. Its logged deletion sync p95 is 66 ms over 10 deletions.

For 0000028, `src/test-req-001-notice-rules.test.ts` holds 6 tests. They cover REQ-001 AC-1 to AC-3, the size cap close, and both paths of `startWithin`. `e2e/test-req-002-refused-banner.spec.ts` holds 2 tests for REQ-002 AC-1 and AC-2, with the refusal at `localhost`. `e2e/test-req-003-board-start-message.spec.ts` holds 3 tests for REQ-003 AC-1 to AC-3: no context, no WebGL, and a lost context.

For 0000029, `src/test-req-001-chunk-groups.test.ts` and its `.built` file check the size rule, the three named chunks, and the 500 kB limit on a real build. `src/test-req-002-renderers-on-demand.test.ts` and its `.built` file check that the built page preloads no renderer chunk. A `*.built.test.ts` file builds the page. It runs with the unit tests and stays out of mutation runs, because Stryker makes the code larger. `e2e/test-req-003-split-page-board.spec.ts` holds 2 tests. One checks the page fetches each library chunk, and one syncs a note between two split pages.

The end-to-end run starts sync-server, Vite, and `vite preview` with a fresh build. Its logged sync p95 is 74 ms over 20 edits. The limit is 500 ms.

For 0000034, `e2e/test-req-003-editor-keeps-edits.spec.ts` holds 3 tests with two browsers. They cover REQ-003 AC-1 to AC-3: an editor closed without typing, edits in two places, and an emoji swap.

For 0000056, `src/timing.ts` runs a warm-up round, then keeps the best of five timed rounds (ADR-0040). The voice position and board distance tests use it. `src/test-req-001-best-of-rounds.test.ts` checks it with a fake clock.

For 0000063, `src/test-req-001-delete-button-rule.test.ts` checks the 48 pixel rule. `e2e/test-req-002-zoomed-out-drag.spec.ts` drags a selected note at zoom 0.1.

For 0000059, `src/test-req-003-outage-sentence.test.ts` checks the `auth-unavailable` banner and that it keeps the sign-in.

For 0000046, `src/test-req-001-refusal-sign-out.test.ts` checks that only `unauthorised` signs the person out. `e2e/test-req-002-composing-keys.spec.ts` sends composing keys through the Chrome DevTools Protocol. `e2e/test-req-003-delete-after-edit.spec.ts` deletes a note after an edit.

For 0000045, `src/test-req-003-build-settings.test.ts` checks that a blank sync URL and a blank client id fall back to their defaults.

For 0000036 and later, these unit files cover single rules.


- `src/test-req-001-first-within.test.ts`: a slow read before one within the limit, no read within it, and the voice tests keep their limits.
- `src/test-req-001-copy-name.test.ts` and `src/test-req-002-sign-out-clear.test.ts`: copy names per account, and the sign-out clear with and without a database list.
- `src/test-req-001-frame-self.test.ts`: `frame-src` with and without sign-in.
- `src/test-req-001-flush-before-destroy.test.ts` and `e2e/test-req-001-switch-keeps-text.spec.ts`: a flush runs before the document closes, and typed text survives a board switch.
For 0000039, `src/test-req-001-page-wheel-zoom.test.ts` holds 2 tests for page-mode and other wheel steps.
For 0000049, `e2e/test-req-001-text-inside-note.spec.ts` holds 2 pixel tests for long and short note text.
For 0000050, `src/test-req-001-pixel-ratio-watch.test.ts` and `src/test-req-002-text-zoom-resolution.test.ts` hold 2 tests each.
For 0000033, `src/test-req-002-token-client.test.ts` holds 2 tests for the token client and the policy. `e2e-auth/test-req-001-token-panel.spec.ts` covers the panel against Keycloak (0000066).

For 0000066, the sign-in suite runs against a real Keycloak with seven users. Each test file signs in with its own users through `e2e-auth/sign-in.ts`.

- `e2e-auth/test-req-001-token-panel.spec.ts` issues a token in the panel, reads the board with it, and revokes it.
- `e2e-auth/test-req-002-offline-copy.spec.ts` checks the offline copy name holds the subject, and that sign-out deletes it.
- `e2e-auth/test-req-003-signed-in-voice.spec.ts` checks that two people link voice and that one person's two tabs don't.

For 0000068, `src/test-req-001-cross-browser-projects.test.ts` checks the Firefox and WebKit projects and the CI job. The `cross-browser` CI job runs the core voice, live cursor, and sign-in specs in both engines.

## Voice on the service

For 0000121, these unit tests cover the page's side of voice (ADR-0103). The SDK's own tests cover the audio, the microphone, and the return after a drop.

| File in `src/` | Covers |
|---|---|
| `test-req-001-ticket-source.test.ts` | The ticket request, its time limit, and its refusals |
| `test-req-002-board-voice.test.ts` | Join, retry, stop, cancelled join, mute, one entry per person, and close |
| `test-req-002-voice-position.test.ts` | Cursor, last cursor, and centre of the view |
| `test-req-002-voice-bar.test.ts` | Buttons and sentences |
| `test-req-002-voice-page.test.ts` | The page joins after sign-in, and keeps the call over a history reset |
| `test-req-002-voice-build.test.ts` | The policy, the settings, and the image |
| `test-req-002-voice-on-demand.test.ts` | The page never loads LiveKit before a voice join |
| `test-req-001-voice-roster.test.ts` | Muted and off-board marks |
| `test-req-001-board-distances.test.ts` | The distances of the board in `deploy/proximity/apps.json` |
| `test-req-004-cache-return.test.ts` | The presence after a return from the cache |

`pnpm run e2e:voice` runs the browser tests in `e2e-voice/` against LiveKit. It needs `LIVEKIT_BIN`.

For 0000132, `src/test-req-001-connector-line.test.ts` covers the heads, the rounded corners, the presses, and that each anchor lies on its outline. `src/test-req-002-connect-objects.test.ts` runs the editor through drawing, moving, and growing. `e2e/test-req-001-connected-diagrams.spec.ts` holds 3 tests, one with two browsers.

For 0000133, `src/test-req-001-frames.test.ts` runs the editor over a frame and its contents. `src/test-req-002-templates.test.ts` builds each template, and checks that its notes and lines stay apart. `e2e/test-req-002-frames-and-templates.spec.ts` holds 2 tests, one with two browsers.

For 0000134, `src/test-req-001-ink.test.ts` covers the lines, the pen, the eraser, and the stamps. `e2e/test-req-001-ink-and-stamps.spec.ts` holds 2 tests, one with two browsers.

For 0000135, `src/test-req-001-board-session.test.ts` covers the session. `e2e/test-req-001-workshop-tools.spec.ts` holds 4 tests with two browsers each.

For 0000136, `src/test-req-001-prototypes.test.ts` covers the order of frames, the links, the parts, and the SVG drawing. `e2e/test-req-001-prototypes.spec.ts` holds 2 tests.

For 0000137, `src/test-req-001-comments.test.ts` covers the threads as one person sees them. `e2e/test-req-001-comments.spec.ts` holds 2 tests, one with two browsers.

For 0000138, `src/test-req-001-pictures.test.ts` covers uploads, retries, drops, pastes, and board files. `e2e/test-req-001-pictures-and-files.spec.ts` holds 4 tests, one of them on the built page. `src/test-req-001-page-controls.test.ts` holds 16 tests that press the buttons of the style bar, the share menu, the player, and the tools.

For 0000139, `src/test-req-001-home-page.test.ts` and `src/test-req-002-view-only.test.ts` cover the list, the recent boards, and every command of a viewer. `e2e/test-req-001-home-page.spec.ts` holds 2 tests. One test in `e2e-auth/test-req-004-board-members.spec.ts` changes a role. `src/test-req-001-home-and-session-controls.test.ts` presses the buttons of the home page, the comments, and the session bar.

For 0000140, `src/test-req-002-diagram-page.test.ts` holds 2 tests for the dialog and the paste. `e2e/test-req-002-diagram-page.spec.ts` holds 1 test.

For 0000141, `src/test-req-001-board-sight.test.ts` holds 5 tests, `src/test-req-002-keyboard-only.test.ts` holds 10, and `src/test-req-003-smooth-board-view.test.ts` holds 7 more. `e2e/test-req-001-large-board.spec.ts` holds 1 test, and `e2e/test-req-003-axe.spec.ts` holds 2.

For 0000142, `src/test-req-001-gestures.test.ts` holds 6 tests, and `e2e/test-req-001-gestures.spec.ts` holds 1.

For 0000143, `src/test-req-001-home-page.test.ts` and `src/test-req-001-home-and-session-controls.test.ts` cover each way to remove a board. `e2e/test-req-001-home-page.spec.ts` copies a board with a picture. One test in `e2e-auth/test-req-004-board-members.spec.ts` leaves and deletes a board.

For 0000148, `src/test-req-001-find-words.test.ts`, `src/test-req-002-small-map.test.ts`, `src/test-req-003-live-cursors.test.ts`, and `src/test-req-004-say-and-react.test.ts` cover the parts. `e2e/test-req-001-see-and-find.spec.ts` holds 3 tests.

For 0000149, `src/test-req-004-version-history.test.ts` holds 14 tests, and `e2e/test-req-004-version-history.spec.ts` holds 1.

For 0000150, `src/test-req-003-shared-computer.test.ts` and `e2e-auth/test-req-003-shared-computer.spec.ts` cover the shared computer. The CSP, frame rule, and member panel tests cover the rest.

For 0000151, `src/test-req-001-format-text.test.ts`, `src/test-req-001-rich-layout.test.ts`, `src/test-req-002-note-tags.test.ts`, and `e2e/test-req-001-rich-notes.spec.ts` cover styled text and tags.

For 0000152, `src/test-req-001-tables.test.ts`, `src/test-req-002-cards.test.ts`, and `e2e/test-req-001-tables-and-cards.spec.ts` cover tables and tasks.

For 0000153, `src/test-req-001-mentions.test.ts`, `src/test-req-001-home-and-session-controls.test.ts`, and `e2e-auth/test-req-002-mentions.spec.ts` cover names and notices.

For 0000154, `src/test-req-001-branches.test.ts` and `e2e/test-req-001-mind-maps.spec.ts` cover branches, layouts, and sorted notes.

For 0000155, these tests cover templates, the PDF, and pictures from another board:

- `src/test-req-001-own-templates.test.ts`
- `src/test-req-002-pdf-file.test.ts`
- `src/test-req-001-pictures.test.ts`
- `e2e/test-req-001-pictures-and-files.spec.ts`
- `e2e-auth/test-req-001-own-templates.spec.ts`

For 0000156, `src/test-req-001-comfort.test.ts` and `e2e/test-req-001-comfort.spec.ts` cover the colours, the app, and the page without a network.

For 0000157, `src/test-req-002-panels.test.ts` and `src/test-req-002-signed-in-page.test.ts` cover the panels, the dots of a vote, and the page of a signed-in person.

For 0000159, `src/test-req-001-open-links.test.ts` covers the address, the door of a guest, the link form, comments through the server, and the frame rule. `e2e-auth/test-req-001-open-links.spec.ts` holds 3 tests with real guests, members, and axe-core.

For 0000160, four files cover the new shapes, the code blocks, the icons and emoji, and the notes and grid: `src/test-req-001-more-shapes.test.ts`, `test-req-002-code-blocks.test.ts`, `test-req-003-icons-and-emoji.test.ts`, and `test-req-004-notes-and-grid.test.ts`. `e2e/test-req-001-more-to-place.spec.ts` holds 5 tests.

For 0000161, `src/test-req-001-activities.test.ts` covers the polls, turns, groups, names, and high fives, and `src/test-req-004-board-music.test.ts` the music. `e2e/test-req-001-activities.spec.ts` holds 3 tests with two browsers.

For 0000162, `src/test-req-001-slides.test.ts` covers the slides, the talk, and the window of the speaker. `src/test-req-003-walks.test.ts` covers the recorded walks. `e2e/test-req-001-present-and-record.spec.ts` holds 4 tests, one with a test microphone.

For 0000163, `src/test-req-002-board-shelf.test.ts` covers the home page with its spaces, stars, bin, and search. `e2e-auth/test-req-001-spaces.spec.ts` holds 2 tests with signed-in people.

For 0000164, `src/test-req-002-names-on-the-board.test.ts` covers names, calls, and links. `src/test-req-003-work-and-mail.test.ts` covers the two lists and the mail choice. `e2e-auth/test-req-001-news-by-mail.spec.ts` follows one mail through both pages.

For 0000165, `src/test-req-001-documents.test.ts` covers the layout, the looks, the buttons, undo, and files. `e2e/test-req-001-documents.spec.ts` covers the editor itself, with two browsers and axe-core.

For 0000166, `src/test-req-002-plan.test.ts` covers the foot of a card, the columns, the lanes, the sorting, and the days. `e2e/test-req-002-plan.spec.ts` covers the three views, a poll, and 500 tasks.

For 0000167, `src/test-req-001-bent-lines.test.ts` covers the handles and the drawn jumps. `src/test-req-002-lanes-layers-classes.test.ts` covers both panels and the class box. `src/test-req-003-diagram-files.test.ts` covers the XML, ZIP, draw.io, and Visio readers. `e2e/test-req-001-pro-diagrams.spec.ts` covers them in a browser.

For 0000168, `src/test-req-001-rows.test.ts` covers rows in and out, and the parts of a large page. `src/test-req-002-commands.test.ts` covers replace and the command list. `src/test-req-003-backup.test.ts` covers the ZIP file, the waits, and the home page. `e2e/test-req-001-in-and-out.spec.ts` and `e2e-auth/test-req-003-backup.spec.ts` cover them in a browser.

For 0000169, `src/test-req-001-media.test.ts` covers cards, players, uploads, and files. `src/test-req-003-crop-and-pages.test.ts` covers the crop and the pages of a PDF file. `e2e/test-req-001-media.spec.ts` covers all of it in a browser, with a fake microphone and on the built page.
