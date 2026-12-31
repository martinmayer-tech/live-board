---
title: "ADR 0116: Ink as shares of a box"
summary: "A stroke stores its points once, as whole shares of its box. A stamp goes along with the object under its middle."
status: "accepted"
component: "board-model"
version: "0.95.0"
---
# ADR-0116 - Ink as shares of a box

**Feature:** 0000134-ink-and-stamps
**Decided by:** agent
**Date:** 2026-12-31T08:28:46Z

## Context

A hand makes hundreds of points in a second. A board has a size limit of 4 MiB, and each point that syncs costs every person. People also resize strokes, and put stamps on notes that then move.

## Decision

- An `ink` element holds a box and one string of points. Each point is a whole number from 0 to 10,000 across the box.
- The page simplifies a stroke to within 0.6 of a screen pixel, and writes it once, when the pointer lifts.
- One stroke holds 2,000 points at most.
- The eraser takes away whole strokes, and only strokes.
- A `stamp` element holds one emoji from a list of 16, so each one has a name in words.
- A stamp goes along with a note or a shape when its middle lies on it. As with frames, nothing stores the link (ADR-0115).

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Sync each point as it comes | Others watch the hand | Hundreds of writes for each stroke, kept in the history | The cursor already shows the hand |
| Absolute points | No arithmetic | A move rewrites every point | Moves are the common change |
| An eraser that cuts strokes | Finer control | One stroke becomes several, and two erasers conflict | Undo and a new stroke do the same |

## Consequences

**Positive:** a move or a resize of a stroke writes at most four numbers.

**Negative:** others see a stroke only when it is complete.

**Risks:** a very large stroke loses detail, since its box has 10,000 steps.
