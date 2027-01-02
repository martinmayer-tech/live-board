# Migration proposal: media files

**Component:** sync-server
**Kind:** additive
**Decision:** ADR-0153, decided by the agent

## Change

Migration 0015 creates two tables. One row of `board_media` is one video or sound file of a board.

| Column | Type | Holds |
|--------|------|-------|
| `board`, `id` | text | a board name `board:{id}`, and the id that the page picks |
| `size` | integer | all bytes of the file |
| `type` | text | the type that the first part shows, or nothing before it |
| `author_id` | text | the person who adds it |
| `done` | boolean | true once every part is there |
| `created_at` | timestamptz | when the server got it |

One row of `board_media_parts` is one part of 2 MiB, with its number in `part` and its content in `bytes`.

## Why

A file of 50 MB in one row needs that much memory for each request. Parts keep each request small, and the page can show how far it is.

## Destructive operations

None.
