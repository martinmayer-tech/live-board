---
title: "ADR 0111: Eleventh goal rows"
summary: "Eleven features turn the note board into a collaboration platform. Each one ships a whole activity."
status: "accepted"
component: "canvas-web"
version: "0.91.0"
---
# ADR-0111 - Eleventh goal rows

**Feature:** none, a roadmap split
**Decided by:** agent, on a goal that the human set
**Date:** 2026-12-31T07:25:57Z

## Context

The board syncs, signs people in, and carries voice, but it holds sticky notes only. The human wants a platform like FigJam and Miro, for diagrams, retrospectives, prototyping, and alignment. The Event Storming app shows which workshop features people use.

## Decision

Eleven rows, in this order:

- The drawing toolkit comes first, because every later object uses its selection, style, and undo.
- Connectors and frames follow. Templates, prototypes, and text diagrams build on both.
- Workshop tools, prototypes, and comments each ship one activity from start to end.
- Sharing, agents, and the scale check close the goal.

"Alignment" has two meanings here. The toolkit lines up objects. The workshop tools line up people, with votes and an agreement scale.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| One row per object type | Small changes | About forty merges | Few rows would show a useful outcome |
| Adopt a whiteboard SDK | Much ready code | It replaces PixiJS and Yjs, and some licences limit use | It breaks the Limits table |
| Copy code from Event Storming | Tested code | Its stickies follow one method | The ideas carry over, and the model does not |

## Consequences

**Positive:** people can use each row once it merges.

**Negative:** each row is a large change to review.

**Risks:** the page can slow down as objects grow. The last row measures it.
