---
title: "ADR 0112: Elements beside notes"
summary: "Every new object lives in one elements root with one table of field rules. Notes keep their own root."
status: "accepted"
component: "board-model"
version: "0.92.0"
---
# ADR-0112 - Elements beside notes

**Feature:** 0000131-drawing-toolkit
**Decided by:** agent
**Date:** 2026-12-31T07:45:36Z

## Context

The board held notes only. Each later row adds objects: shapes, text, connectors, frames, ink, and comments. Boards, offline copies, and agents already hold notes in the `notes` root.

## Decision

- A second root, `elements`, holds every new object. Its `kind` field picks a row in one table of field rules.
- The table checks each write and each read. A value that fails its rule on read gives the fallback, or hides the element when the field has none.
- A field equal to its fallback isn't stored, so a small object stays small.
- Notes stay in `notes`. They gain optional fields for order, group, lock, and text size, with the same rules.
- `items.ts` reads both roots as one list, sorted by order and then id. The page works on that list only.
- A history reset copies elements as it copies notes (ADR-0078).
- `exchange.ts` turns items into JSON and back. It checks foreign JSON through the same rules, and takes at most 5,000 items.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Move notes into the new root | One root | It rewrites every stored board and offline copy | An old page would lose the notes |
| One root per kind | Small readers | Each kind needs its own sync, reset, and undo code | Every row would repeat it |
| A Yjs array for the order | A true list | Two people who reorder can make copies | A number per object merges without loss |

## Consequences

**Positive:** a new kind is one row in a table, and sync, offline work, reset, and undo come with it.

**Negative:** an open page from before this version doesn't show elements until it reloads.

**Risks:** two people can give objects the same order number. The id then decides, so each page shows the same order.
