-- Migration 0005: the pictures of each board, each under the hash of its bytes (ADR-0120).
CREATE TABLE IF NOT EXISTS board_pictures (
  board text NOT NULL,
  id text NOT NULL,
  type text NOT NULL,
  bytes bytea NOT NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board, id)
);

-- A picture is compressed already, so PostgreSQL stores it as it is.
ALTER TABLE board_pictures ALTER COLUMN bytes SET STORAGE EXTERNAL;
