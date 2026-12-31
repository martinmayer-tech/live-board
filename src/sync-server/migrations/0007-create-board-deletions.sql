-- Migration 0007: boards that their owner deleted. The row stays, so nobody claims the name again (ADR-0125).
CREATE TABLE IF NOT EXISTS board_deletions (
  board text PRIMARY KEY,
  deleted_by text NOT NULL,
  deleted_at timestamptz NOT NULL DEFAULT now(),
  purged_at timestamptz
);

CREATE INDEX IF NOT EXISTS board_deletions_due ON board_deletions (deleted_at) WHERE purged_at IS NULL;
