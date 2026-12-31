# Changelog (0000142-touch-and-trackpad, 31 Dec 2026)

**Feature:** Touch and trackpad
**Version:** 0.103.0
**PR:** [#23](https://github.com/martinmayer-tech/live-board/pull/23)

## What changed

- Two fingers on a touch screen move and zoom the board.
- Two fingers on a trackpad move the board, and a pinch zooms it. A mouse wheel still zooms.
- A press that the system ends leaves nothing behind.
- CI runs the mutation tests of the page in three parts, and gives one score.

## Why

People join a board from a tablet or a laptop, and expect the gestures of other apps (ADR-0124).
