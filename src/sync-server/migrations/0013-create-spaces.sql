-- Migration 0013: spaces with shared boards, stars, the bin, and a digest of each board (ADR-0147).
CREATE TABLE IF NOT EXISTS spaces (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS space_members (
  space uuid NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  user_id text NOT NULL,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'member', 'commenter', 'viewer')),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (space, user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS space_members_one_owner ON space_members (space) WHERE role = 'owner';
CREATE INDEX IF NOT EXISTS space_members_user ON space_members (user_id);

CREATE TABLE IF NOT EXISTS space_invites (
  code_hash bytea PRIMARY KEY,
  space uuid NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('member', 'commenter', 'viewer')),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS space_invites_space ON space_invites (space);

CREATE TABLE IF NOT EXISTS space_boards (
  board text PRIMARY KEY,
  space uuid NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS space_boards_space ON space_boards (space);

CREATE TABLE IF NOT EXISTS board_stars (
  user_id text NOT NULL,
  board text NOT NULL,
  PRIMARY KEY (user_id, board)
);

ALTER TABLE board_documents ADD COLUMN IF NOT EXISTS sketch jsonb;
ALTER TABLE board_documents ADD COLUMN IF NOT EXISTS words text;
ALTER TABLE board_documents ADD COLUMN IF NOT EXISTS word_items text;

ALTER TABLE board_deletions ADD COLUMN IF NOT EXISTS people jsonb;
ALTER TABLE board_deletions ADD COLUMN IF NOT EXISTS space uuid;
CREATE INDEX IF NOT EXISTS board_deletions_by ON board_deletions (deleted_by) WHERE purged_at IS NULL;

-- One row per person and board: the higher one of their own role and their role through the space. Nobody owns a board through a space.
CREATE OR REPLACE VIEW board_access AS
SELECT DISTINCT ON (board, user_id) board, user_id, name, role, added_at, space
FROM (
  SELECT board, user_id, name, role, added_at, NULL::uuid AS space FROM board_members
  UNION ALL
  SELECT b.board, m.user_id, m.name, CASE m.role WHEN 'owner' THEN 'member' ELSE m.role END, greatest(b.added_at, m.added_at), b.space
  FROM space_boards b JOIN space_members m ON m.space = b.space
) AS ways
ORDER BY board, user_id, array_position(ARRAY['owner', 'member', 'commenter', 'viewer'], role), space NULLS FIRST;
