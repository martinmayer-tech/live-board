---
title: "Board model test coverage"
summary: "The unit test count and what the suite covers for board-model."
---
# Test coverage

## Mutation score

`pnpm run mutation` runs Stryker on `src/` (ADR-0082). It fails below the break threshold. App CI runs it on each pull request, in three `mutation-model-part` jobs. The job `mutation-model-score` gives one score for all of them (ADR-0126).

| Measured on 2026-12-28 | Break threshold |
|------------------------|-----------------|
| 93.37% | 93% |

The first run scored 78.15%. Tests in `test-req-002-*-survivors.test.ts` raised it. These survivors remain, and each is equivalent or unreachable:

- `history.ts`: 7. A clock offset that `Math.max` absorbs, guards whose catch returns the same empty map, and a `destroy()` on a copy that nobody returns.
- `notes.ts`: 33. Zero-length inserts and deletes, reads past the string end, and unique ids that never compare equal. Row 67 removed the unreachable anchor check (ADR-0084).
- `presence.ts`: 4. Type checks that `Number.isFinite` or the colour list already cover.

## Measured coverage

`pnpm run test` in this package measures V8 coverage of `src/` (ADR-0081). It fails below the floor.

| Metric | Measured on 2026-12-26 | Floor |
|--------|------------------------|-------|
| Lines | 100% | 99% |
| Branches | 98.73% | 98% |
| Functions | 100% | 99% |
| Statements | 99.76% | 99% |

The suite has 54 unit tests in 11 files. Run it with `pnpm exec vitest run` from `src/board-model`. All 54 tests pass.

- `test/test-req-001-board-schema.test.ts` holds 21 tests. They cover REQ-001 AC-1 to AC-3 of 0000001, plus defaults, id rules, input limits, malformed remote notes, and merges.
- `test/test-req-001-presence-schema.test.ts` holds 8 tests. They cover REQ-001 AC-1 to AC-3 of 0000004, the size constant, `readPresence`, and colour contrast.
- `test/test-req-001-delete-note.test.ts` holds 3 tests. They cover REQ-001 AC-1 to AC-3 of 0000027: a removal, a missing id with no update, and a deletion that wins over a concurrent edit.
- `test/test-req-001-surrogate-safe-text.test.ts` holds 3 tests. They cover REQ-001 AC-1 to AC-3 of 0000034: emoji that share a high or low surrogate, and the cut at 2,000.
- `test/test-req-002-merged-text-edit.test.ts` holds 3 tests. They cover REQ-002 AC-1 to AC-3 of 0000034: an unchanged commit, edits in two places, and a deleted note.
- `test/test-req-001-malformed-presence.test.ts` holds 1 test. It covers REQ-001 AC-1 of 0000042: `stampPresence` gives no presence for primitives, `null`, and arrays.
- `test/test-req-001-embed-repair.test.ts` holds 3 tests. They cover REQ-001 AC-1 to AC-3 of 0000043: a set and a commit on a text with an embed, and replicas that agree.
- `test/test-req-002-exact-text-type.test.ts` holds 2 tests. They cover REQ-002 AC-1 and AC-2 of 0000043: a `Y.XmlText` note leaves the list, and edits to it throw.
- `test/test-req-003-well-formed-text.test.ts` holds 3 tests. They cover REQ-003 AC-1 to AC-3 of 0000043: lone surrogates read as U+FFFD on both replicas.
- `test/test-req-001-overlong-note.test.ts` to `test/test-req-005-line-ends.test.ts` cover 0000061 (ADR-0043). They hold 8 tests. The tests cover a merged note, an edit start on 64,000 items, edge inserts, a second commit, an embed, and line ends.

No integration or end-to-end tests exist for this component.
- `test/test-req-001-listed-colour.test.ts`: a stamped colour reads, and free-form colours drop.
- `test/test-req-001-presence-schema.test.ts` also covers REQ-003 of 0000121: a voice field from an older page drops, whatever it holds. `src/test-req-002-printable-names.test.ts` covers `visibleName`.
- `test/test-req-001-connectors.test.ts`: ends, sides, copies, and deletes of connectors, and each route in eight orientations (0000132).
- `test/test-req-001-ink.test.ts`: the coding of strokes, refused points, and the emoji of a stamp (0000134).
- `test/test-req-001-activities.test.ts`: polls, turns, groups, music, and hidden names (0000161).
- `test/test-req-001-walk.test.ts`: slides, talks, and the track of a walk (0000162).
- `test/test-req-001-more-to-place.test.ts`: the rule for icon paths, code blocks, and the new shapes (0000160).
- `test/test-req-001-session.test.ts`: the timer, private marks, votes, broken values, and the view (0000135).
- `test/test-req-001-links.test.ts`: links, and what a deletion or a copy does to them (0000136).
- `test/test-req-001-comments.test.ts`: threads, their places, and broken values (0000137).
- `test/test-req-001-pictures.test.ts`: the picture element, and pictures in a board file (0000138).
- `test/test-req-001-title.test.ts`: the title, its limits, and a history reset (0000139).
- `test/test-req-001-facts.test.ts`: batches of objects for agents (0000140).
- `test/test-req-002-diagram.test.ts` and `test/test-req-002-diagram-routes.test.ts`: flowcharts from text (0000140).
- `test/test-req-001-item-reader.test.ts`: the reader against `listItems` after 400 random changes (0000141).
- `test/test-req-003-presence-extras.test.ts`: the selection, the words, and the reaction in presence (0000148).
- `test/test-req-003-restore.test.ts`: the objects of an older version (0000149).

For 0000151, `test/test-req-001-rich-text.test.ts` and `test/test-req-002-note-tags.test.ts` cover marks, tags, and writers.

For 0000152, `test/test-req-001-table.test.ts` and `test/test-req-002-card.test.ts` cover tables and tasks.

For 0000153, `test/test-req-001-mentions.test.ts` covers the people whom a message names.

For 0000154, `test/test-req-002-layouts.test.ts` covers the places and the ways of joined boxes.

For 0000160, `test/test-req-001-outlines-and-bounds.test.ts` also holds where a line meets each outline, and the limits of a comment.

For 0000163, `test/test-req-004-digest.test.ts` covers the sketch and the words of a board.

For 0000164, `test/test-req-002-named.test.ts` covers the field `named` and `readItem`.

For 0000165, `test/test-req-001-documents.test.ts` covers the reader of Markdown, its speed on hostile text, and the live text.

For 0000166, `test/test-req-001-plans.test.ts` covers the fields of a task, the steps, the order, and the estimate.

For 0000167, `test/test-req-001-shaped-lines.test.ts` covers bends and jumps, and `test/test-req-002-lanes-and-layers.test.ts` covers lanes and layers. `test/test-req-003-diagram-languages.test.ts` covers the diagram languages, their errors, and their limits.

For 0000168, `test/test-req-001-csv.test.ts` covers the reader and the writer of CSV.

For 0000169, `test/test-req-001-media.test.ts` covers the new fields, addresses, and crops, and the files in a board file.
