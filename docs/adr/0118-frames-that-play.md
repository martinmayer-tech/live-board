---
title: "ADR 0118: Frames that play"
summary: "A shape or a text holds the id of the frame that it opens. The player draws items as SVG from plain data."
status: "accepted"
component: "canvas-web"
version: "0.97.0"
---
# ADR-0118 - Frames that play

**Feature:** 0000136-prototypes
**Decided by:** agent
**Date:** 2026-12-31T08:49:39Z

## Context

People want to try an idea before anyone builds it. The board already has frames for screens and shapes for parts. It lacks a way to go from one screen to the next, and a view with one screen alone.

## Decision

- A `shape` and a `text` gain a `link` field with the id of a frame.
- Deleting a frame clears the links to it. A copy of several frames links to the copies.
- In a group, the largest object carries the link.
- The player shows one frame over the whole window. A press on a linked object opens its frame, and Back returns.
- A function turns each item into SVG elements as plain data. The player shows them through React, and an export can write the same data to a file.
- Wireframe parts are shapes and text in a group, so each one takes any style.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Play on the PixiJS canvas | One renderer | No text for screen readers, and no export | SVG gives both |
| Connectors as links | Visible flow | Lines cover the screens | A field stays out of the way |
| New kinds for parts | Fewer objects | A schema change for each part | Shapes do the job |

## Consequences

**Positive:** the frames of any board also work as slides.

**Negative:** two drawings of each item must look alike. Text can wrap a few pixels apart.

**Risks:** a page from before this version drops the link when it copies an object.
