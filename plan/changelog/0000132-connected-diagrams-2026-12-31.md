# Changelog (0000132-connected-diagrams, 31 Dec 2026)

**Feature:** Connected diagrams
**Version:** 0.93.0
**PR:** [#12](https://github.com/martinmayer-tech/live-board/pull/12)

## What changed

- A connector joins any two objects and follows them. It takes a label, three routes, and seven heads.
- A dot on each side of a selected object draws a connector on a drag. On a click, it adds a joined copy.
- Control or Command with an arrow key adds the next step of a diagram from the keyboard.
- **Connect in order** joins a whole selection.
- A key now reaches the board straight after a click on a bar.

## Why

Flows, organisation charts, and data models need lines that stay joined (ADR-0114).
