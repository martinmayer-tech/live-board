# Design - 0000140-agent-parity

## Feature

- Problem: agents work with notes alone, and nobody can turn text into a diagram.
- Version: 0.101.0 (minor)

## Product Layer

- US-001: As a person with an agent, I want it to use the whole board, so that it helps with diagrams and reviews.
- US-002: As a planner, I want to write a flowchart as text, so that I need not place each box.

## Architecture Layer

- `board-model` gains objects as facts, and diagrams from text (ADR-0122).
- `sync-server` gains the item and comment routes.
- `agent-mcp` gains seven tools.
- `canvas-web` gains the diagram dialog, and a paste of a flowchart.

## Scope

- In: every object but new pictures, comments, and flowcharts.
- Out: an event stream of objects, frames for subgraphs, and other Mermaid diagrams.

## Risks

- An agent breaks a board. Likelihood low, impact medium. A batch is checked on a copy first, and people can undo or lock.
