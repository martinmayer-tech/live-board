# Design - 0000143-board-care

## Feature

- Problem: the list of boards only grows, and nobody can delete, leave, or copy a board.
- Version: 0.104.0 (minor)

## Product Layer

- US-001: As an owner, I want to delete a board, so that my list shows only live work.
- US-002: As a member, I want to leave a board, so that it goes from my list.
- US-003: As a person, I want to copy a board, so that I start from earlier work.

## Architecture Layer

- `sync-server` gains `DELETE /api/v1/boards/{id}`, the table `board_deletions`, and an erase after 30 days (ADR-0125).
- `canvas-web` gains a button on each card of the home page, and a copy in the menu for files.

## Scope

- In: delete, leave, forget, and copy.
- Out: a bin on the home page, and a new owner for a board.

## Risks

- A person deletes the wrong board. Likelihood low, impact high. The page asks first, and an operator can bring it back for 30 days.
