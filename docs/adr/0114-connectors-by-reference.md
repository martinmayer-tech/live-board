---
title: "ADR 0114: Connectors by reference"
summary: "A connector stores the ids of its objects. Each page works out where it runs, so a move writes nothing to it."
status: "accepted"
component: "board-model"
version: "0.93.0"
---
# ADR-0114 - Connectors by reference

**Feature:** 0000132-connected-diagrams
**Decided by:** agent
**Date:** 2026-12-31T08:05:01Z

## Context

A diagram needs lines that stay joined while people move objects. Two people can move both ends at once, and one can delete an object while another draws to it.

## Decision

- A `connector` is one more element kind (ADR-0112). Each end holds an object id, a side, and a resting place.
- `listItems` resolves the ends and gives the connector a box, so selection and zoom treat it as any other item.
- The side `auto` faces the other end. A drop near the middle of a side pins that side.
- Three routes exist: right angles, straight, and curved. The right-angle route picks the shortest of four lines, and one that turns back on itself loses.
- Deleting an object writes the last place into its connectors. If a peer didn't do so, the resting place counts.
- A connector never joins another connector.
- A dot on each side of a selected object starts a connector on a drag. On a click, it adds a joined copy.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Store the whole line | Drawing needs no lookup | Each move rewrites each joined line | Two moves at once would leave a line behind |
| Delete lines with their object | No loose ends | It removes the work of another person | People rejoin a loose end in one drag |
| Route around every object | Fewer crossings | Lines jump while people drag | A chosen side solves most cases |

## Consequences

**Positive:** a drag of ten joined objects writes ten objects and no line.

**Negative:** each page computes each line again when the board changes.

**Risks:** a line can cross an object that sits between its ends.
