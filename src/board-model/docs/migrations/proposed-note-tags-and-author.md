# Migration proposal: tags and writers of notes

**Component:** board-model
**Kind:** additive
**Decision:** ADR-0135, decided by the agent

## Change

A note in the Yjs root `notes` gets two optional fields:

| Field | Type | Absent means |
|-------|------|--------------|
| `tags` | string, up to 5 tags of 24 characters with a comma between them | no tag |
| `author` | string, up to 64 characters | nobody signed it |

## Why

People sort notes by topic, and want to know whom to ask about one. One string merges as a whole and compares like every other field.

## Destructive operations

None. Older pages ignore both fields and keep them.
