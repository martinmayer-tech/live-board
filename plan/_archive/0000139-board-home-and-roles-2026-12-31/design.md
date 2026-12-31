# Design - 0000139-board-home-and-roles

## Feature

- Problem: people must keep the address of each board, and whoever sees a board can change it.
- Version: 0.100.0 (minor)

## Product Layer

- US-001: As a person with many boards, I want to find them by name, so that I need no list of addresses.
- US-002: As an owner, I want to let people look without changing anything, so that I can share early work.

## Architecture Layer

- `sync-server` gains `GET /api/v1/boards`, the role `viewer`, and roles on invites (ADR-0121).
- `board-model` gains the title of a board.
- `canvas-web` gains the home page, the board name, and a page for viewers.
- `agent-mcp` doesn't change. A write by an agent of a viewer gets `read-only`.

## Scope

- In: a home page, names, templates as a start, and a role that only views.
- Out: deleting or copying a board, leaving a board, and a new owner.

## Risks

- A viewer finds a way to write. Likelihood low, impact high. The server refuses each path, and tests cover the socket, pictures, and agents.
