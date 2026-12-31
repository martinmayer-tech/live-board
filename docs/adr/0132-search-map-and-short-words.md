---
title: "ADR 0132: Search, a small map, and short words"
summary: "The page searches the objects that it holds, and presence carries the selection, the words, and the reactions of each person."
status: "accepted"
component: "canvas-web"
version: "0.107.0"
---
# ADR-0132 - Search, a small map, and short words

**Feature:** 0000148-see-and-find
**Decided by:** agent
**Date:** 2026-12-31T21:31:59Z

## Context

People lose their place on a large board, and can't find words on it. They see the pointers of others, but not what they hold. Without voice, a short answer needs a comment that stays for ever.

## Decision

- **Search** runs in the page, over the objects that it holds. Case and accents make no difference. Enter shows one match after the other.
- **Private notes** never match, and neither does their cover.
- **The map** draws one mark per object on a canvas of its own, at most once per frame. A press or a drag moves the board. The browser remembers whether it is open.
- **The selection** travels in presence as one frame around all selected objects.
- **Words and reactions** travel in presence too. Words go out on Enter, and show for 8 seconds. The board stores neither.
- **The server** stamps the new fields as it does the cursor. It strips hidden characters, cuts words at 120, and accepts only the emoji of the stamps.
- **Pointers** redraw only for the people that an event names, at most once per frame.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Send the id of each selected object | One frame for each object | A large selection passes the 1 KiB limit of presence | One frame tells enough |
| Send words while a person types | It feels quick | Others read half sentences, and a screen reader says each one | Enter is a clear decision to speak |
| Take over the search of the browser everywhere | One key at all times | The browser search helps in dialogs and lists | The key works while the board has the keyboard |

## Consequences

**Positive:** nothing here changes the board, so a viewer has all of it.

**Negative:** search leaves out comments, which have a list of their own.

**Risks:** three more buttons fill the bar. A narrow screen hides the zoom and key buttons.
