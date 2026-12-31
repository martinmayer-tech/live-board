---
title: "ADR 0115: Frames hold by place"
summary: "A frame stores no list of its contents. It carries whatever lies wholly inside it. Templates are plain items in the page's code."
status: "accepted"
component: "canvas-web"
version: "0.94.0"
---
# ADR-0115 - Frames hold by place

**Feature:** 0000133-frames-and-templates
**Decided by:** agent
**Date:** 2026-12-31T08:22:38Z

## Context

People divide a board into areas, and move each area as one. Two people can drag the same note into two frames at once. A new board also needs a starting point for a known kind of session.

## Decision

- A `frame` is one more element kind with a name and a fill.
- It stores no contents. A move, a copy, or an alignment takes along every item that lies wholly inside.
- Frames draw behind all other items, whatever their depth.
- A press takes a frame by its name or its edge. The area inside stays free for a press on the board.
- Deleting a frame keeps its contents. Resizing it leaves them in place.
- A template is a function that returns new items. The gallery draws each preview from the same items.
- Tests build every template, and check that its notes and lines stay apart.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Store a parent on each item | Contents survive an overlap | Two moves at once can disagree with the picture | What people see must decide |
| Templates as stored boards | People can edit them | It needs storage, rights, and a migration | Copy and paste already carries a board across |
| Templates as pictures plus JSON files | Designers can draw them | Pictures drift from the items | One source can't drift |

## Consequences

**Positive:** no write joins an item to a frame, so nothing can conflict.

**Negative:** an item that crosses the edge stays behind.

**Risks:** the templates add to the size of the page.
