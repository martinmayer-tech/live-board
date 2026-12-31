# Design - 0000136-prototypes

## Feature

- Problem: a team wants to feel how a design works before it builds it.
- Version: 0.97.0 (minor)

## Product Layer

- US-001: As a designer, I want to link screens and play them, so that others can try the idea.
- US-002: As a person without design tools, I want ready parts of a screen, so that I can sketch one in minutes.

## Architecture Layer

- `board-model` gains the `link` field (ADR-0118).
- `canvas-web` gains the player, the parts, and the SVG drawing of items.
- `sync-server` and `agent-mcp` don't change.

## Scope

- In: links, a player with keys, 18 screens and parts, and two templates.
- Out: scrolling inside a screen, transitions, and input in fields.

## Risks

- The SVG and the canvas drift apart. Likelihood medium, impact low. Both read the same outlines and lines.
