# Design - 0000137-comments

## Feature

- Problem: people who review a board at another time have no place to ask.
- Version: 0.98.0 (minor)

## Product Layer

- US-001: As a reviewer, I want to pin a question to a place, so that the answer lands there.
- US-002: As an owner of a board, I want to resolve threads, so that I see what is left.

## Architecture Layer

- `board-model` gains threads (ADR-0119).
- `canvas-web` gains the comment tool, the pins, the thread, and the list.
- `sync-server` and `agent-mcp` don't change.

## Scope

- In: threads on places and objects, answers, resolving, and a list.
- Out: mentions, mail, and marks for unread threads.

## Risks

- A person reads a name on a comment as proof. Likelihood low, impact medium. Only members of a board can write on it.
