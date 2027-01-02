# Migration proposal: slides and talks

**Component:** board-model
**Kind:** additive
**Decision:** ADR-0146, decided by the agent

## Change

| Place | Field | Type |
|-------|-------|------|
| A `frame` in `elements` | `notes` | the words of the speaker, up to 4,000 characters |
| A `frame` in `elements` | `skip` | true for a slide that stays out of a talk |
| A `frame` in `elements` | `step` | the place among the slides from 1. 0 means by its place on the board |
| The root `session` | `talk` | the awareness client of the presenter, and the id of their frame |

## Why

Frames play as slides, with an order, notes, and an audience.

## Destructive operations

None. An older page ignores the new fields.
