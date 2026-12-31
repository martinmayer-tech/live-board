---
title: "ADR 0113: Board editor apart from drawing"
summary: "One editor class holds tools, selection, gestures, and undo. The PixiJS view only draws, and the bars are React."
status: "accepted"
component: "canvas-web"
version: "0.92.0"
---
# ADR-0113 - Board editor apart from drawing

**Feature:** 0000131-drawing-toolkit
**Decided by:** agent
**Date:** 2026-12-31T07:45:36Z

## Context

`board-view.ts` mixed drawing with input, and only browser tests covered it. ADR-0019 allowed one selected note and no undo. A toolkit needs many gestures, and each one needs fast tests.

## Decision

- `board-editor.ts` holds the tool, the selection, the gestures, the commands, and the undo stack. It reaches the page through a small `Surface` interface, so Node tests run it whole.
- Geometry, shape outlines, hit tests, and keys are pure functions in their own files.
- `board-view.ts` keeps the canvas, the camera, and the drawing. Stryker skips the drawing files, and the browser tests cover them.
- React draws the tool rail, the style bar, and the view bar from one small state store.
- Undo covers the person's own changes only. One gesture is one step.
- A drag on empty board pans, and Shift with a drag selects by box. A wheel zooms, as before (ADR-0058).
- A shape catches a press inside its outline only. Text blocks and notes use their box.

This replaces the one-note selection of ADR-0019. Its delete rules stay.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Extend `board-view.ts` | No new parts | Every gesture needs a browser test | Slow tests, and a file that nobody can follow |
| Undo for the whole board | One history | A person can undo what another person is writing | It destroys other people's work |
| Drag on empty board selects | FigJam does it | A drag has panned this board since the first version | People would lose the gesture they know |

## Consequences

**Positive:** Node tests cover the gestures in milliseconds.

**Negative:** the editor and the view share the item list, so each must refresh the other.

**Risks:** the undo stack grows with the session. A history reset clears it.
