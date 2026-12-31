---
title: "ADR 0121: A home page and viewers"
summary: "The board holds its own title, and the store keeps a copy for the list. A viewer gets a read-only connection."
status: "accepted"
component: "sync-server"
version: "0.100.0"
---
# ADR-0121 - A home page and viewers

**Feature:** 0000139-board-home-and-roles
**Decided by:** agent
**Date:** 2026-12-31T09:34:09Z

## Context

A person with ten boards must keep ten addresses. An owner who shares a board also gives the right to change it.

## Decision

- The title lives in the `meta` map of the document, so it changes for everyone at once and works offline. Each store writes a copy to `board_documents.title`.
- `GET /api/v1/boards` lists the boards of the signed-in person. For an open board, the server reads the title from the document.
- The bare address shows the home page. The lobby stays at `#lobby`. Without sign-in, the browser remembers its last 50 boards.
- `viewer` joins the roles `owner` and `member`. An invite carries a role, and the owner changes the role of others.
- A viewer connects read-only, so the server drops what they write. They can't add pictures, and their agent tokens only read.
- A change of role closes the person's connections with code 4410 and reason `role-changed`. The page joins again with the new role.
- The page remembers that it only views, so nobody writes before the server answers. It drops local changes that a viewer may not send.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Title in a table alone | One source for the list | No live change, and none offline | A name is part of the board |
| A public view link | No account for guests | Anyone with the link reads the board | Only members open a board (ADR-0093) |
| Hide the tools and trust the page | No server change | A changed page writes anyway | The server decides |

## Consequences

**Positive:** people share work in progress without fear of changes.

**Negative:** a viewer can't comment or vote. They still talk by voice.

**Risks:** the changes of a person who turns into a viewer while offline get lost.
