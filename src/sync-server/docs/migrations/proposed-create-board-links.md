# Migration proposal: create board_links and allow commenters

**Component:** sync-server
**Kind:** additive
**Decision:** ADR-0143, decided by the agent

## Change

```sql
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
```

## Why

An owner opens a board to everyone with a link, and the server needs its role, end, and password. A person with the role `commenter` writes comments and nothing else.

## Destructive operations

None. Each new check accepts every value that the old one did, and no row changes.

## Rollback

Drop the table, and give each commenter the role `viewer` before the old checks return. A rollback is destructive and needs human approval.
