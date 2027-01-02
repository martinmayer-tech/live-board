-- Migration 0011: one open link per board, and a role that only comments (ADR-0143).
CREATE TABLE IF NOT EXISTS board_links (
  board text PRIMARY KEY,
  id uuid NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('member', 'commenter', 'viewer')),
  password text,
  epoch integer NOT NULL DEFAULT 1,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE board_members DROP CONSTRAINT IF EXISTS board_members_role_check;
ALTER TABLE board_members ADD CONSTRAINT board_members_role_check CHECK (role IN ('owner', 'member', 'commenter', 'viewer'));

ALTER TABLE board_invites DROP CONSTRAINT IF EXISTS board_invites_role_check;
ALTER TABLE board_invites ADD CONSTRAINT board_invites_role_check CHECK (role IN ('member', 'commenter', 'viewer'));
