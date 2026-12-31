---
title: "ADR 0124: Two fingers move the board"
summary: "Two fingers move and zoom the board on a touch screen and a trackpad. A mouse wheel still zooms."
status: "accepted"
component: "canvas-web"
version: "0.103.0"
---
# ADR-0124 - Two fingers move the board

**Feature:** 0000142-touch-and-trackpad
**Decided by:** agent
**Date:** 2026-12-31T10:29:24Z

## Context

A touch screen had no way to zoom, and each finger pressed on its own. On a trackpad, two fingers zoomed when a person wanted to move. The browser gives both a trackpad and a mouse wheel as the same wheel event.

## Decision

- Two fingers on a touch screen move and zoom the board, whatever the tool. The board stays under the fingers.
- The second finger ends the press of the first one, and takes back what that press did.
- A new press waits until every finger has left the screen.
- A wheel event moves the board when it has a sideways part, or when its jump is below 50 pixels. A larger jump zooms, as a mouse wheel does.
- Events less than 250 ms apart belong to one movement, and keep its meaning.
- A wheel event with Ctrl or Command is a pinch, so it always zooms.
- A press that the system ends also takes back what it did.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| The wheel always moves the board | One rule | People with a mouse lose the zoom that they know | A break for present users |
| A setting | Exact | Each person must find it | The rule fits most devices |

## Consequences

**Positive:** a tablet and a laptop work as people expect.

**Negative:** a smooth mouse wheel with small jumps moves the board. Ctrl with the wheel zooms there.

**Risks:** a device with odd wheel events gets the wrong meaning. The keys and the zoom buttons still work.
