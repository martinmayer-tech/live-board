# Design - 0000142-touch-and-trackpad

## Feature

- Problem: a tablet can't zoom, and a trackpad can't move the board.
- Version: 0.103.0 (minor)

## Product Layer

- US-001: As a person with a tablet or a laptop, I want two fingers to move and zoom the board, so that I find my way without a button.

## Architecture Layer

- `canvas-web` reads fingers and wheels in `gestures.ts` (ADR-0124).
- The editor can take back a press.

## Scope

- In: two-finger gestures, and presses that the system ends.
- Out: a long press for a menu, turns, and gestures with three fingers.

## Risks

- A mouse with a smooth wheel moves the board. Likelihood medium, impact low. Ctrl with the wheel zooms.
