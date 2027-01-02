---
title: "ADR 0150: The plan is a view of the cards, and arrows give their order"
summary: "A card holds tags, points, a first day, and steps. Lanes, a table, and a timeline read and change the cards of the board."
status: "accepted"
component: "board-model, canvas-web, agent-mcp"
version: "0.124.0"
---
# ADR-0150 - The plan is a view of the cards, and arrows give their order

**Feature:** 0000166-planning
**Decided by:** agent
**Date:** 2027-01-02T10:06:56Z

## Context

A card had a status, a person, and a day. Nobody saw all tasks of a board at once, or what comes first.

## Decision

- A card gets a first day, points, tags, and steps. The steps are live text, so two people tick at once.
- A connector with one arrow between two cards says which comes first. The model stores no second list of links.
- The plan is a window over the board with lanes, a table, and a timeline. It reads the cards and changes them, and it stores nothing.
- A card in a column of the board moves to the column of its new status, and stays inside its frame.
- A lane shows its tasks by day, then by place. Dragging uses the browser's own drag, and a menu does the same for touch and keys.
- The timeline shows up to 1,500 days around today. Other tasks go in a list below it.
- A poll can name a card. Its result is the number that most people chose, and the larger of two that lead.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A plan as an object on the board | It lies beside other work | Tasks would live in two places | One set of tasks never differs |
| A list of blockers on each card | No line on the board | It can contradict the arrows | The arrow is there already |
| A library for timelines | Less code | Styles and a licence of its own | The bars need 200 lines |
| An order by hand in a lane | People rank tasks | A field for each view | Days and tags come first |

## Consequences

**Positive:** a change in the plan shows on the board at once, and the other way round. Agents plan through the same fields.

**Negative:** a plan covers one board. Nobody ranks tasks by hand inside a lane.

**Risks:** older pages ignore the new fields, and keep them when they change a card.
