-- Migration 0009: comments that a person has not seen yet, which name them or answer them (ADR-0137).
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
