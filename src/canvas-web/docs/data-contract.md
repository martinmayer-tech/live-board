---
title: "Data Contract: canvas-web"
summary: "Defines the browser-local offline copy that canvas-web owns."
status: "active"
version: "0.2.0"
---
# Data Contract - canvas-web

**Component:** canvas-web
**Feature:** 0000002-board-persistence
**Owner:** canvas-web
**Schema Version:** 0.2.0

> canvas-web owns only browser-local data. `sync-server` owns the shared board (ADR-0006).

## Tables

### IndexedDB database `offline:{subject}:{board name}`

`y-indexeddb` 9.0.12 creates one database per account and board, such as `offline:4f2a:board:lobby` (ADR-0049). The subject is URI-encoded. With sign-in off, the name is the board name alone.

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|------------|
| updates (store) | Yjs update bytes | no | none | written by `y-indexeddb` only |
| custom (store) | key and value | no | none | unused |

**Indexes:**
- Auto-increment key on `updates`.

**Relationships:**
- The stored updates rebuild the board replica. The notes inside follow the `sync-server` data contract.

### `localStorage`

| Key | Holds | Written |
|-----|-------|---------|
| `live-board:recent` | The last 50 boards of a page without sign-in: id, title, and time | When a board opens or its title changes (ADR-0121) |
| `live-board:shared-computer` | A mark that other people use this browser too. The page then writes no offline copy, and keeps the mark below for the tab only (ADR-0134) | When a person ticks or clears the choice |
| `live-board:guest:{link code}` | The guest token of an open link, with its name and its end. On a shared computer, `sessionStorage` holds it (ADR-0143) | When a guest enters. A refusal deletes it |
| `live-board:guest-name` | The last name that a guest gave | When a guest enters |
| `live-board:grid` | The look of the grid, and whether objects snap to it (ADR-0144) | When a person chooses either |
| `live-board:pointers`, `live-board:volume` | Whether the page shows the pointers of others, and how loud it is (ADR-0145) | When a person chooses either |
| `live-board:view-only:{offline copy name}` | A mark that the account only views this board | When the server names the role |

## Invariants

- Only `y-indexeddb` writes the database.
- The copy merges with the server board through Yjs on reconnect.
- Sign-out deletes the account's copies and unprefixed copies from earlier versions (ADR-0049).
- Sign-out deletes the view-only marks of the account.
- A page never opens another account's copy.

## Migration History

| ID | Version | Description | Status | Destructive |
|----|---------|------------|--------|------------|
| M-001 | 0.2.0 | Offline copy per board name | applied | no |
| M-002 | 0.24.0 | Offline copy per account and board, cleared at sign-out (ADR-0049) | applied | no |
