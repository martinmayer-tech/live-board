# Migration proposal: bends, lanes, and layers

**Component:** board-model
**Kind:** additive
**Decision:** ADR-0151, decided by the agent

## Change

| Place | Field | Type |
|-------|-------|------|
| A note, and each object in `elements` | `layer` | the id of a layer, or nothing |
| A `connector` in `elements` | `bends` | up to 20 places such as `200,80 200,160` |
| A `connector` in `elements` | `jumps` | true for a line that jumps over others |
| A `connector` in `elements` | `startHead`, `endHead` | two more heads, `hollowTriangle` and `hollowDiamond` |
| A `frame` in `elements` | `lanes`, `laneWay`, `laneSizes` | up to 20 names, one on each line, with their way and their shares |
| A `shape` in `elements` | `shape` | one more outline, `classBox` |
| The new root `layers` | each id | `{ name, hidden, locked, at }` |

## Why

Large diagrams need control over lines, lanes, and layers. Imported diagrams bring all of them.

## Destructive operations

None. An older page ignores the new fields, and draws a box for the new outline.
