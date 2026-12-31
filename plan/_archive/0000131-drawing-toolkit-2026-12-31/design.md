# Design - 0000131-drawing-toolkit

## Feature

- Problem: the board holds sticky notes only. People can't draw a diagram, line things up, or undo a mistake.
- Version: 0.92.0 (minor)

## Product Layer

- US-001: As a person on a board, I want to draw shapes and text, so that I can show more than a list of ideas.
- US-002: As a person on a board, I want to arrange many items at once and undo it, so that I can tidy without fear.

## Architecture Layer

- `board-model` gains the `elements` root and one list of items (ADR-0112).
- `canvas-web` gains an editor apart from the drawing, and three bars (ADR-0113).
- `sync-server` and `agent-mcp` don't change. Agents still see notes only, until row 0000140.

## Scope

- In: shapes, text blocks, selection, resize, style, order, groups, locks, copies, snapping, undo, keys.
- Out: connectors, frames, ink, pictures, rotation, and other people's selections.

## Risks

- An open page from before this version hides elements. Likelihood high for an hour, impact low. A reload fixes it.
- Reading every item on each change is slow on a very large board. Row 0000141 measures it.
