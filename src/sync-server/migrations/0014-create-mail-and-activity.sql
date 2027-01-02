-- Migration 0014: news by mail, calls from objects, followers, and who did what (ADR-0148).
ALTER TABLE board_notices DROP CONSTRAINT IF EXISTS board_notices_kind_check;
ALTER TABLE board_notices ADD CONSTRAINT board_notices_kind_check CHECK (kind IN ('mention', 'answer', 'follow', 'object', 'card'));

-- The time of the mail with the notice. People have seen the older ones on the home page, so none of them goes out.
ALTER TABLE board_notices ADD COLUMN IF NOT EXISTS mailed_at timestamptz;
UPDATE board_notices SET mailed_at = now() WHERE mailed_at IS NULL;

CREATE TABLE IF NOT EXISTS mail_people (
  user_id text PRIMARY KEY,
  address text,
  choice text NOT NULL DEFAULT 'soon' CHECK (choice IN ('soon', 'daily', 'never')),
  stop_code text NOT NULL UNIQUE,
  mailed_at timestamptz,
  seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS board_followers (
  board text NOT NULL,
  user_id text NOT NULL,
  PRIMARY KEY (board, user_id)
);

CREATE TABLE IF NOT EXISTS board_activity (
  id uuid PRIMARY KEY,
  board text NOT NULL,
  user_id text NOT NULL,
  name text NOT NULL,
  added integer NOT NULL,
  changed integer NOT NULL,
  deleted integer NOT NULL,
  items text[] NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS board_activity_board ON board_activity (board, ended_at DESC);
CREATE INDEX IF NOT EXISTS board_activity_age ON board_activity (ended_at);
