# Migration proposal: code, icons, shapes, and emoji

**Component:** board-model
**Kind:** additive
**Decision:** ADR-0144, decided by the agent

## Change

The Yjs root `elements` gets two kinds. Both hold the common fields of a box.

| Kind | Field | Type |
|------|-------|------|
| `code` | `text` | live text up to 10,000 characters |
| `code` | `language` | one of `LANGUAGES`. Absent means plain text |
| `code` | `dark` | true or false. Absent means a light ground |
| `code` | `fontSize` | as in other kinds |
| `icon` | `path` | SVG path data on a grid of 24, up to 3,000 characters |
| `icon` | `name` | what the icon shows, up to 64 characters |
| `icon` | `stroke`, `link` | as in other kinds |

Two fields take more values than before:

- `shape` of a shape takes 41 more names.
- `stamp` of a stamp takes any one emoji.

## Why

People draw processes, software, and networks, share code, and mark ideas with more than 16 emoji.

## Destructive operations

None. An older page leaves out a kind that it doesn't know. It draws an unknown shape as a rectangle and an unknown stamp as a thumb, and keeps the data of both.
