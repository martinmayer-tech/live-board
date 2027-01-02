-- Migration 0012: recorded walks through a board, with a voice (ADR-0146).
CREATE TABLE IF NOT EXISTS board_walks (
  id uuid PRIMARY KEY,
  board text NOT NULL,
  title text NOT NULL,
  author_id text NOT NULL,
  author text NOT NULL DEFAULT '',
  length_ms integer NOT NULL,
  track jsonb NOT NULL,
  sound_type text,
  sound bytea,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS board_walks_board ON board_walks (board, created_at);
