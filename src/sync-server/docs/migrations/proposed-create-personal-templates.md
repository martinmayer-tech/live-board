# Migration proposal: create personal_templates

**Component:** sync-server
**Kind:** additive
**Decision:** ADR-0139, decided by the agent

## Change

```sql
CREATE TABLE IF NOT EXISTS personal_templates (
  id uuid PRIMARY KEY,
  user_id text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 64),
  file text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS personal_templates_user ON personal_templates (user_id, created_at);
```

## Why

A person keeps a set-up that they use often, and starts other boards from it. No board owns it, so it needs a place of its own.

## Destructive operations

None. The change drops, renames, and rewrites nothing.

## Rollback

Drop the table. A rollback is destructive and needs human approval. People then lose their own templates, and the boards stay.
