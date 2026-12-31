-- Migration 0006: view-only members, invites with a role, and the title of each stored board (ADR-0121).
ALTER TABLE board_members DROP CONSTRAINT IF EXISTS board_members_role_check;
ALTER TABLE board_members ADD CONSTRAINT board_members_role_check CHECK (role IN ('owner', 'member', 'viewer'));

ALTER TABLE board_invites ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'viewer'));

ALTER TABLE board_documents ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS board_members_user ON board_members (user_id);
