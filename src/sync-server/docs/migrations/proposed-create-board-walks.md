# Migration proposal: recorded walks

**Component:** sync-server
**Kind:** additive
**Decision:** ADR-0146, decided by the agent

## Change

Migration 0012 creates the table `board_walks`. One row holds one recorded walk through a board.

| Column | Type | Holds |
|--------|------|-------|
| `id` | uuid | the walk |
| `board` | text | a board name `board:{id}` |
| `title` | text | its name |
| `author_id`, `author` | text | the person who recorded it |
| `length_ms` | integer | how long it takes |
| `track` | jsonb | the views and the pointer over time |
| `sound_type`, `sound` | text, bytea | the voice, or nothing |
| `created_at` | timestamptz | when the server got it |

## Why

The board document has a size cap and goes to every page, so the sound stays apart from it, as pictures do (ADR-0120).

## Destructive operations

None.
