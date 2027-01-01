# Migration proposal: create board_notices

**Component:** sync-server
**Kind:** additive
**Decision:** ADR-0137, decided by the agent

## Change

```sql
CREATE TABLE IF NOT EXISTS board_notices (
  board text NOT NULL,
  user_id text NOT NULL,
  message text NOT NULL,
  thread text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('mention', 'answer')),
  author text NOT NULL,
  words text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board, user_id, message)
);

CREATE INDEX IF NOT EXISTS board_notices_user ON board_notices (user_id, created_at);
CREATE INDEX IF NOT EXISTS board_notices_age ON board_notices (created_at);
```

## Why

The home page shows each person the comments that name them or answer them. The boards stay closed until someone opens one, so the server keeps a short record beside them.

## Destructive operations

None. The change drops, renames, and rewrites nothing.

## Rollback

Drop the table. A rollback is destructive and needs human approval. People then lose their list of new comments, and the comments stay.
