-- Migration 0010: the templates that people keep for themselves, each as a board file (ADR-0139).
CREATE TABLE IF NOT EXISTS personal_templates (
  id uuid PRIMARY KEY,
  user_id text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 64),
  file text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS personal_templates_user ON personal_templates (user_id, created_at);
