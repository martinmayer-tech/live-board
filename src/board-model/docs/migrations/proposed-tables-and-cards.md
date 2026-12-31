# Migration proposal: tables and cards

**Component:** board-model
**Kind:** additive
**Decision:** ADR-0136, decided by the agent

## Change

The Yjs root `elements` gets two kinds. Both hold the common fields of a box.

| Kind | Field | Type |
|------|-------|------|
| `table` | `cells` | live text up to 10,000 characters, with a tab between cells and a new line between rows |
| `table` | `columns` | the shares of the width with commas between them. Absent means equal |
| `table` | `header` | true or false. Absent means that the first row is a head |
| `table` | `textColour`, `fontSize`, `fill`, `stroke` | as in other kinds |
| `card` | `text`, `textColour`, `fontSize`, `fill` | as in other kinds |
| `card` | `status` | `todo`, `doing`, `review`, `blocked`, or `done` |
| `card` | `person` | a name of up to 64 characters |
| `card` | `due` | a day such as 2026-12-31 |

## Why

One live text merges the work of two people in two cells, and agents and spreadsheets read it.

## Destructive operations

None. Older pages leave out a kind that they don't know, and keep its data.
