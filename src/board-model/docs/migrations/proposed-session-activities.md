# Migration proposal: session activities

**Component:** board-model
**Kind:** additive
**Decision:** ADR-0145, decided by the agent

## Change

The Yjs root `session` gets five fields, and the document gets the root `answers`.

| Root | Key | Value |
|------|-----|-------|
| `session` | `poll` | `id`, `kind` (`one`, `many`, or `words`), `question`, `choices`, and `open` |
| `session` | `turns` | `names` in their order, and `at`, the place of the person whose turn it is |
| `session` | `rooms` | `frames`, and `of`, which gives the group of each awareness client |
| `session` | `music` | `calm`, `focus`, `bright`, or an empty text |
| `session` | `nameless` | true while a group works without names |
| `answers` | `{poll}:{voter}` | the numbers of the choices, or own words, with commas between them |

The `reaction` of a presence takes any single emoji. Before, it took the 16 stamps.

## Why

A group asks questions, draws an order, and splits up, and each page shows the same state.

## Destructive operations

None. An older page ignores the new fields.
