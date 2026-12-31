# Migration proposal: create board_versions

**Component:** sync-server
**Kind:** additive
**Decision:** ADR-0133, decided by the agent

## Change

```sql
CREATE TABLE IF NOT EXISTS board_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board text NOT NULL,
  name text NOT NULL DEFAULT '',
  author_id text,
  author text NOT NULL DEFAULT '',
  state bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS board_versions_board ON board_versions (board, created_at);
```

## Why

People need older versions of a board, to look at and to bring back. An empty name marks a version that the server kept by itself.

## Destructive operations

None. The change drops, renames, and rewrites nothing.

## Rollback

Drop the table. A rollback is destructive and needs human approval. Every version is then lost, and the boards stay as they are.
