# Design - 0000134-ink-and-stamps

## Feature

- Problem: people sketch and react faster than they write.
- Version: 0.95.0 (minor)

## Product Layer

- US-001: As a person in a workshop, I want to draw by hand, so that I can show an idea that has no words yet.
- US-002: As a reader of a note, I want to put a stamp on it, so that others see what I think.

## Architecture Layer

- `board-model` gains the `ink` and `stamp` kinds, and the coding of points (ADR-0116).
- `canvas-web` gains the pen, the highlighter, the eraser, and the stamps.
- `sync-server` and `agent-mcp` don't change.

## Scope

- In: strokes, colours, widths, whole-stroke erasing, and 16 stamps.
- Out: pressure, cutting a stroke in two, and emoji outside the list.

## Risks

- A long session of drawing fills the board. Likelihood low, impact medium. The simplified strokes keep each one small.
