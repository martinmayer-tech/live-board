---
title: "ADR 0152: Rows, large pages, commands, and a backup go through the page"
summary: "The page reads and writes CSV, large PDF pages, and ZIP backups itself. One new route gives the contents of a board to its members."
status: "accepted"
component: "board-model, sync-server, canvas-web"
version: "0.126.0"
---
# ADR-0152 - Rows, large pages, commands, and a backup go through the page

**Feature:** 0000168-in-and-out
**Decided by:** agent
**Date:** 2027-01-02T11:15:17Z

## Context

Teams keep work in spreadsheets and documents beside the board. People also want their own copy of each board.

## Decision

- The page reads and writes CSV, PDF, and ZIP files itself, with no new dependency.
- A window shows what the rows become before they go on the board. Column names decide which field takes a cell.
- The page reads only dates that mean one day, such as 2026-12-31 or 31.12.2026.
- A cell that starts with a sign such as `=` gets a mark, so no spreadsheet runs it.
- A large PDF page holds several pictures side by side. The page draws one after the other.
- Ctrl+K opens one list of actions, objects, and boards.
- `GET /api/v1/boards/{id}/file` gives the contents to members. It leaves out private writing and the accounts that a text names.
- The page packs the backup, one board after the other, and waits when the server is busy.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| XLSX files | No step through CSV | A large reader | Spreadsheets read CSV |
| A PDF of lines and letters | Sharp at any size | It needs the fonts | Two pixels for each one of the board print well |
| The server packs the backup | One request | Long work for one person | The page has the time |
| A route for all boards | Fewer calls | Answers of any size | One board stays within limits |

## Consequences

**Positive:** ideas from a spreadsheet land as notes. A person leaves with their boards.

**Negative:** a backup holds no comments and no votes. A browser tab must stay open while it runs.

**Risks:** a board of 100,000 pixels across loses sharpness, since a page takes 36 parts at most.
