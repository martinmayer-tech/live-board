# Design - 0000133-frames-and-templates

## Feature

- Problem: a blank board gives a group no start, and a full one has no areas.
- Version: 0.94.0 (minor)

## Product Layer

- US-001: As a facilitator, I want a ready board for a known session, so that we start at once.
- US-002: As a person on a large board, I want named areas that move as one, so that I can arrange it.

## Architecture Layer

- `board-model` gains the `frame` kind (ADR-0115).
- `canvas-web` gains the frame tool, the template library, and the gallery.
- `sync-server` and `agent-mcp` don't change.

## Scope

- In: frames, 21 templates in six groups, search, and previews.
- Out: templates that people save, and a presentation of frames (row 0000136).

## Risks

- An item that crosses the edge stays behind. Likelihood medium, impact low. Undo takes the move back.
