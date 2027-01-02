# Changelog (0000162-present-and-record, 2 Jan 2027)

**Feature:** Present and record
**Version:** 0.120.0
**PR:** [#43](https://github.com/martinmayer-tech/live-board/pull/43)

## What changed

- A list shows the slides. Each one has notes, a place, and a switch that keeps it out of the talk.
- The notes, the next slide, and the time show in a window of their own.
- A presenter shows the slides on every page, with a red light at the pointer. Each person can leave and come back.
- A person records a walk through the board with their voice. Others play it, pause it, and move to any moment.
- The open link of a board shows as a QR code.
- The server keeps walks in the new table `board_walks`.

## Why

A board had no way to present to a group, or to explain itself to a person who comes later (ADR-0146).
