---
title: "ADR 0145: Activities live in the board, and the page makes its own music"
summary: "Polls, turns, groups, music, and hidden names join the session root. Pages compute the results, and Web Audio plays the notes."
status: "accepted"
component: "board-model, canvas-web, sync-server"
version: "0.119.0"
---
# ADR-0145 - Activities live in the board, and the page makes its own music

**Feature:** 0000161-workshop-activities
**Decided by:** agent
**Date:** 2027-01-02T07:48:07Z

## Context

A group could time, vote, and write in private. It had no polls, estimates, order of speakers, small groups, music, or work without names.

## Decision

- Each activity is one field of the session root, and the answers of a poll have the root `answers`. Every page counts the same answers, as for votes (ADR-0117).
- A poll has one answer, several answers, or own words. An estimate is a poll with a deck of numbers, and the page adds its average.
- A group is a frame. Chance spreads the people who are here, and a late person gets a group from the number of their connection.
- The page makes music from notes with Web Audio. All pages count bars from the same moment, so a room hears one music. Each browser keeps its own volume.
- Hidden names take the names off pointers, frames, and notes on each page. The list of people stays.
- A reaction takes any single emoji. Two raised hands that meet show a high five on every page.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|-------------|
| Answers on the server | Nobody reads them early | New tables and routes, and no poll offline | Groups trust each other, as for votes |
| Music files | Richer sound | Licences, and megabytes for each page | Notes need no file |
| A board for each group | Groups can't disturb each other | The work ends up in many places | Frames keep it on one board |
| Hidden names on the server | Nobody can look them up | The server would have to drop the names that comments and people need | The aim is a calm page |

## Consequences

**Positive:** a session runs from start to end on the board.

**Negative:** a person who reads the board data finds open answers and hidden names.

**Risks:** a browser plays no sound before the first press. The music then starts with that press.
