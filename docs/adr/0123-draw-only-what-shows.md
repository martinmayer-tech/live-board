---
title: "ADR 0123: Draw only what shows"
summary: "A large board draws only what lies in the view, and only after a change. Keys and a spoken selection open the board to people without a pointer."
status: "accepted"
component: "canvas-web"
version: "0.102.0"
---
# ADR-0123 - Draw only what shows

**Feature:** 0000141-scale-and-access
**Decided by:** agent
**Date:** 2026-12-31T10:25:56Z

## Context

The goal asks for a smooth board with 2,000 objects, and for work from the keyboard. The page drew every object in every frame, also at rest. On the development machine, a frame of 2,000 objects took about 0.3 seconds in software drawing.

## Decision

- The view renders after a change, and never at rest.
- An object gets its drawing when it first comes near the view. Outside the view it stays hidden.
- Text below 3 pixels stays away. A frame draws at most 60 texts anew, and none during a zoom.
- Only a note whose text may not fit gets a mask, since each mask breaks a batch.
- `ItemReader` in `board-model` reads only the objects that changed. The others keep their identity.
- A browser test holds the script time of each step within a budget. Drawing time stays out, since a test machine draws in software.
- Enter places the object of the current tool in the middle of the view. Alt with an arrow changes a size.
- A status line names the selection, and a dialog lists the keys.
- axe-core checks the pages against WCAG 2.2 A and AA in a browser test. It is a dev dependency.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Draw tiles into textures | Cheap pans | Blurs in a zoom, and each edit redraws a tile | More code for less |
| A spatial index | Fast lookups | A second structure to keep right | A walk over 2,000 boxes costs little |
| A hidden HTML list of objects | Known to screen readers | 2,000 more elements | The status line gives the same facts |

## Consequences

**Positive:** a board at rest costs nothing, which saves a battery.

**Negative:** text sharpens a moment after a zoom.

**Risks:** a new drawing path must mark the view as stale, or its change waits for the next one. Machine checks find only some barriers, so a review with a screen reader remains open.
