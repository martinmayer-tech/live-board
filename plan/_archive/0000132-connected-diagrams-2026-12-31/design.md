# Design - 0000132-connected-diagrams

## Feature

- Problem: people can place shapes, but a flow, an organisation chart, or a data model needs lines that stay joined.
- Version: 0.93.0 (minor)

## Product Layer

- US-001: As a person who draws a diagram, I want lines that follow my objects, so that I can rearrange it freely.
- US-002: As a person who draws a flow, I want to add the next step with one click or key, so that the tool keeps up with me.

## Architecture Layer

- `board-model` gains the `connector` kind and the route rules (ADR-0114).
- `canvas-web` gains the connector tool, the dots, the end handles, and the drawing.
- `sync-server` and `agent-mcp` don't change.

## Scope

- In: joined and loose ends, sides, three routes, seven heads, labels, growth by dot and by key, and connecting a selection.
- Out: bend points that people drag, routes around other objects, and diagrams from text (row 0000140).

## Risks

- A line can cross an object between its ends. Likelihood medium, impact low. A chosen side moves the line.
