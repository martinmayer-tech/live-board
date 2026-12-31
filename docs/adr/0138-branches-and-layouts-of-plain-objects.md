---
title: "ADR 0138: Branches and layouts of plain boxes"
summary: "Tab adds a branch, and one press lays out joined boxes or sorts notes. A mind map is boxes and connectors."
status: "accepted"
component: "board-model"
version: "0.113.0"
---
# ADR-0138 - Branches and layouts of plain boxes

**Feature:** 0000154-mind-maps
**Decided by:** agent
**Date:** 2026-12-31T23:24:05Z

## Context

A person who thinks in branches left the keyboard for each box, and placed boxes and notes by hand. Other tools have a mind map object of its own.

## Decision

- **Objects:** a mind map is boxes and connectors as before. Every tool, export, and agent works on it.
- **Keys:** Tab while writing adds a branch. Alt + Enter adds one more beside it. Enter alone ends the writing.
- **Order:** a new branch moves the others only while each box is where the layout puts it. A box that a person placed by hand stays, and the branch steps aside.
- **Sides:** the first four branches of a middle go right, and later ones share both sides.
- **Layouts:** one press places joined boxes downwards, to the right, or as a mind map. With one box chosen, it takes everything that connectors join to it.
- **Code:** flowcharts from text and boards share one layout in `board-model`.
- **Notes:** one press sorts notes by colour, tag, writer, or votes.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A mind map object | Always in order | No export, tool, or agent knows it | Boxes and connectors do the work |
| Always lay out on a new branch | One rule | Moves boxes that people placed on purpose | The page checks for order first |
| Ctrl + Enter for the next branch | Known from some tools | Many people press it to end their writing | Alt + Enter has no such habit |

## Consequences

**Positive:** a mind map takes no pointer, and a messy diagram takes one press.

**Negative:** Tab no longer leaves the board while a person writes in a box. Enter and Escape end the writing first.

**Risks:** a layout moves the boxes of others. Undo takes it back as one step.
