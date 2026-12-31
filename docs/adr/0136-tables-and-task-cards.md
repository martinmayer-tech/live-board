---
title: "ADR 0136: Tables in one live text, and task cards"
summary: "A table keeps its cells in one live text. A task holds a status, a person, and a day, and a column of a kanban board sets the status."
status: "accepted"
component: "board-model"
version: "0.111.0"
---
# ADR-0136 - Tables in one live text, and task cards

**Feature:** 0000152-tables-and-cards
**Decided by:** agent
**Date:** 2026-12-31T22:55:32Z

## Context

A table on the board is a pile of notes. A task is a note without a person, a day, or a status.

## Decision

- **Table:** a new kind holds all its cells in one live text. A tab stands between cells, and a new line between rows.
- **Limits:** a table holds up to 100 rows, 20 columns, and 10,000 characters.
- **Writing:** a person edits one cell at a time. Tab and Enter go on to another cell.
- **Size:** a row grows with its words. A person drags the line between two columns.
- **Spreadsheets:** copied cells become a table, and a copied table gives its cells.
- **Task:** a new kind `card` holds text, a status, the name of a person, and a day. A late day shows in red.
- **Kanban:** a frame whose title names a status is a column. A person who moves a task into one gives it that status.
- **Agents:** they add, read, and change both kinds through the routes that exist.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| A shared map with one text for each cell | A new row never touches the text of a cell | A second shape of data in the schema, in agents, and in files | One text merges the work of two people as well |
| A column as an object that holds its tasks | The tasks line up by themselves | A second way to group beside frames | Frames move with their content |
| The account in place of the name | Survives a new name | A person can't name someone without an account | ADR-0135 stores names as well |

## Consequences

**Positive:** two people write in one table at once, and both keep their words.

**Negative:** a table has no formulas, joined cells, or sorting.

**Risks:** one person can delete a row while another writes in it. The words of that cell go, and undo brings them back.
