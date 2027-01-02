-- Migration 0015: video and sound files of a board, in parts (ADR-0153).
CREATE TABLE IF NOT EXISTS board_media (
  board text NOT NULL,
  id text NOT NULL,
  size integer NOT NULL,
  type text,
  author_id text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board, id)
);

CREATE INDEX IF NOT EXISTS board_media_open ON board_media (created_at) WHERE NOT done;

CREATE TABLE IF NOT EXISTS board_media_parts (
  board text NOT NULL,
  id text NOT NULL,
  part integer NOT NULL,
  bytes bytea NOT NULL,
  PRIMARY KEY (board, id, part),
  FOREIGN KEY (board, id) REFERENCES board_media (board, id) ON DELETE CASCADE
);
