-- Migration 0008: older versions of each board. An empty name marks one that the server kept by itself (ADR-0133).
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
