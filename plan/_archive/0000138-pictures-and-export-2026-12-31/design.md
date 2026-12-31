# Design - 0000138-pictures-and-export

## Feature

- Problem: people can neither put a picture on a board nor take a board away.
- Version: 0.99.0 (minor)

## Product Layer

- US-001: As a designer, I want to drop screens on a board, so that we talk about the real thing.
- US-002: As an owner of a board, I want to save it as a picture or a file, so that it goes into a report or on another board.

## Architecture Layer

- `sync-server` gains picture routes and the table `board_pictures` (ADR-0120).
- `board-model` gains the `image` element, and pictures in a board file.
- `canvas-web` gains pictures from a file, a paste, or a drop, and the share menu.
- `agent-mcp` doesn't change.

## Scope

- In: pictures, words for them, and export to PNG, SVG, and JSON.
- Out: cropping, moving GIFs, PDF export, and pictures for agents.

## Risks

- Pictures fill the database. Likelihood medium, impact medium. Each board has a limit, and so has each person per minute.
