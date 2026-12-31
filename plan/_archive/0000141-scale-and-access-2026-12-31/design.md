# Design - 0000141-scale-and-access

## Feature

- Problem: a board with many objects gets slow, and some work needs a pointer.
- Version: 0.102.0 (minor)

## Product Layer

- US-001: As a planner, I want a large board to move at once, so that I keep my thread.
- US-002: As a person without a pointer, I want to draw and change a board with keys, so that I take part.

## Architecture Layer

- `board-model` gains `ItemReader` (ADR-0123).
- `canvas-web` draws what shows, and gains keys, a status line, and a list of keys.

## Scope

- In: 2,000 objects, the keyboard, and the axe-core rules for WCAG 2.2 A and AA.
- Out: boards past the 4 MiB cap, a review by people who use a screen reader, and pinch gestures.

## Risks

- A change that no frame shows. Likelihood low, impact medium. Each path that draws marks the view, and tests count the frames.
