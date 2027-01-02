---
title: "ADR 0144: An icon brings its own lines, and code is a kind of its own"
summary: "Shapes stay one list of outlines. Icons store path data, stamps take any emoji, and code blocks colour their words without a library."
status: "accepted"
component: "board-model, canvas-web, agent-mcp"
version: "0.118.0"
---
# ADR-0144 - An icon brings its own lines, and code is a kind of its own

**Feature:** 0000160-more-to-place
**Decided by:** agent
**Date:** 2027-01-02T07:34:37Z

## Context

A board had 12 shapes, 16 stamps, and 8 note colours. Diagrams of processes, software, and networks need more, and code had no place.

## Decision

- `SHAPES` stays one list, now with 53 names. Each shape is an outline with lines inside. The page shows them in five groups.
- The kind `icon` stores SVG path data on a grid of 24. A rule accepts whole commands with numbers in reach, and nothing else.
- A stamp takes any single emoji of the Unicode set. The reader tests it with `\p{RGI_Emoji}`.
- The kind `code` holds live text up to 10,000 characters and a language. The page colours words with one pattern for each language.
- The build turns the icons of Lucide and the emoji names into three files. They load once a person opens the panel.
- A browser keeps the look of the grid and the choice to snap. Neither belongs to the board.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| An icon stores the name of a list entry | Less data | Each page and export needs the whole list, and a renamed entry breaks boards | A board must draw by itself |
| Shiki or Prism for code | Exact colours | Grammar files of several hundred kilobytes, and both write HTML, which the canvas can't show | Runs of five colours are enough on a board |
| Groups of shapes as kinds of their own | Room for special fields | Connectors, exports, and styles need each kind | A shape is an outline |
| One grid for the whole board | Everyone sees the same | One person changes the page of all others | It is a taste |

## Consequences

**Positive:** people draw BPMN, UML, and network diagrams, and share code. An agent adds the same things by name.

**Negative:** older pages draw a new shape as a rectangle until they reload.

**Risks:** path data comes from anyone. The rule keeps anything but numbers and known commands away from the drawing code.
